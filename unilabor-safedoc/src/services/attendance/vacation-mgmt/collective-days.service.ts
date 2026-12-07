import pool from '../../../config/db';
import type { Queryable } from '../../../utils/transaction';
import { aniosCumplidos } from '../engine/vacations';
import { markApplies, normalizePositionKey } from '../engine/vacation-rules';
import { getWorkingDaySets } from '../working-days.service';
import { listCalendarMarks, type CalendarDayRow } from './calendar.service';

/**
 * Dias colectivos (Semana Santa, 24 y 31 de diciembre) tal como le aplican a
 * cada colaborador: misma regla que «Aplicar dias colectivos». Los que
 * descuentan y RH aun no aplica se restan del «Libre» del semestre
 * (loadAllotmentStatus), para que nadie elija ni apruebe dias ya comprometidos.
 */

/** Que pasa con un dia colectivo para un colaborador. */
export type CollectiveOutcome = 'deducts' | 'granted' | 'no_seniority' | 'not_working';

/**
 * fixedByRh: RH fijo un libre mayor a 0 en ese semestre (Excel importado). Ahi manda
 * el Excel: el dia colectivo que descuenta se registra como vacaciones aunque
 * aun no cumpla un año de servicio (decision de RH, 07-dic-2026).
 */
export const classifyCollectiveDay = (input: {
  date: string;
  working: boolean;
  granted: boolean;
  hireDate: string | null;
  fixedByRh?: boolean;
}): CollectiveOutcome => {
  if (!input.working) return 'not_working';
  if (input.granted) return 'granted';
  if (input.fixedByRh) return 'deducts';
  const seniority = input.hireDate ? aniosCumplidos(input.hireDate, input.date) : 0;
  return seniority >= 1 ? 'deducts' : 'no_seniority';
};

export interface EmployeeCollectiveDay {
  date: string;
  label: string;
  half: 1 | 2;
  outcome: CollectiveOutcome;
  /** Ya registrado al colaborador (RH aplico los dias colectivos o ya tenia vacaciones ese dia). */
  applied: boolean;
}

export interface EmployeeCollectiveYear {
  year: number;
  days: EmployeeCollectiveDay[];
  /** Dias colectivos que descuentan de sus vacaciones del año. */
  deducted_days: number;
  /** De esos, los que RH aun no aplica, por semestre (ya restados del «Libre»). */
  pending_by_half: { 1: number; 2: number };
}

interface EmployeeBasis { id: string; hire_date: string | null; branch_id: string | null; position_code: string | null }

/** Dias ya registrados (vacaciones o descanso concedido) de cada colaborador en el rango. */
const loadRegisteredDays = async (employeeIds: number[], from: string, to: string, db: Queryable): Promise<Map<number, Set<string>>> => {
  const { rows } = await db.query<{ employee_id: string; day: string }>(
    `SELECT DISTINCT i.employee_id::text, d::date::text AS day
       FROM attendance.incidents i
       JOIN attendance.incident_types t ON t.id = i.incident_type_id
       CROSS JOIN LATERAL generate_series(GREATEST(i.start_date, $2::date), LEAST(i.end_date, $3::date), interval '1 day') AS d
      WHERE i.employee_id = ANY($1::bigint[]) AND i.incident_status = 'authorized'
        AND (t.deducts_vacation OR t.code = 'company_rest') AND NOT t.is_hourly
        AND i.end_date >= $2::date AND i.start_date <= $3::date`,
    [employeeIds, from, to],
  );
  const map = new Map<number, Set<string>>();
  for (const row of rows) {
    const set = map.get(Number(row.employee_id)) ?? new Set<string>();
    set.add(row.day);
    map.set(Number(row.employee_id), set);
  }
  return map;
};

const halfOf = (date: string): 1 | 2 => (Number(date.slice(5, 7)) <= 6 ? 1 : 2);
const fixedKey = (employeeId: number, date: string): string => fixedHalfKey(employeeId, Number(date.slice(0, 4)), halfOf(date));

/**
 * Semestres (colaborador|año|mitad) con libre fijado por RH mayor a 0. Con libre
 * fijado en 0 (sin vacaciones ese año, p. ej. ingreso reciente) sigue la regla
 * normal: descanso concedido si aun no cumple el año.
 */
export const loadFixedHalves = async (employeeIds: number[], from: string, to: string, db: Queryable = pool): Promise<Set<string>> => {
  const { rows } = await db.query<{ employee_id: string; year: number; half: number }>(
    `SELECT a.employee_id::text, s.year, s.half
       FROM attendance.vacation_allotments a
       JOIN attendance.vacation_semesters s ON s.id = a.semester_id
      WHERE a.employee_id = ANY($1::bigint[]) AND a.fixed_free_days > 0
        AND s.end_date >= $2::date AND s.start_date <= $3::date`,
    [employeeIds, from, to],
  );
  return new Set(rows.map((row) => `${row.employee_id}|${row.year}|${row.half}`));
};

/** El dia cae en un semestre con libre fijado por RH para el colaborador. */
/** Clave del semestre de un colaborador para isFixedByRh / assumeFixed. */
export const fixedHalfKey = (employeeId: number, year: number, half: 1 | 2): string => `${employeeId}|${year}|${half}`;

export const isFixedByRh = (fixed: ReadonlySet<string>, employeeId: number, date: string): boolean => fixed.has(fixedKey(employeeId, date));

/** Dias colectivos del rango de cada colaborador activo (o de los indicados), en pocas consultas. */
const evaluateCollective = async (
  from: string,
  to: string,
  employeeIds: number[] | null,
  db: Queryable,
  /** Semestres que se trataran como fijados por RH aunque aun no lo esten (vista previa de la importacion). */
  assumeFixed: ReadonlySet<string> = new Set(),
): Promise<Map<number, EmployeeCollectiveDay[]>> => {
  const result = new Map<number, EmployeeCollectiveDay[]>();
  const marks = (await listCalendarMarks(from, to, db)).filter((mark) => mark.kind === 'collective');
  if (marks.length === 0) return result;
  const employees = await db.query<EmployeeBasis>(
    `SELECT e.id::text, e.hire_date::text AS hire_date, e.branch_id::text, pp.code AS position_code
       FROM public.employees e LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id
      WHERE e.is_active AND ($1::bigint[] IS NULL OR e.id = ANY($1::bigint[]))`,
    [employeeIds],
  );
  const ids = employees.rows.map((row) => Number(row.id));
  if (ids.length === 0) return result;
  const first = marks[0]!.date;
  const last = marks[marks.length - 1]!.date;
  const [working, registered, fixed] = await Promise.all([
    getWorkingDaySets(ids, first, last, db),
    loadRegisteredDays(ids, first, last, db),
    loadFixedHalves(ids, first, last, db),
  ]);
  for (const key of assumeFixed) fixed.add(key);
  for (const employee of employees.rows) {
    const id = Number(employee.id);
    const positionKey = normalizePositionKey(employee.position_code);
    const branchId = employee.branch_id === null ? null : Number(employee.branch_id);
    const byDate = groupByDate(marks.filter((mark) => markApplies(mark, positionKey, branchId)));
    result.set(
      id,
      [...byDate.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, mark]) => ({
          date,
          label: mark.label,
          half: halfOf(date),
          outcome: classifyCollectiveDay({
            date,
            working: working.get(id)?.has(date) ?? false,
            granted: mark.granted,
            hireDate: employee.hire_date,
            fixedByRh: isFixedByRh(fixed, id, date),
          }),
          applied: registered.get(id)?.has(date) ?? false,
        })),
    );
  }
  return result;
};

/** Igual que al aplicar: el dia deja de descontar si alguna de sus marcas colectivas lo indica. */
const groupByDate = (marks: CalendarDayRow[]): Map<string, { label: string; granted: boolean }> => {
  const byDate = new Map<string, { label: string; granted: boolean }>();
  for (const mark of marks) {
    const prev = byDate.get(mark.date);
    byDate.set(mark.date, { label: prev?.label ?? mark.label, granted: (prev?.granted ?? false) || !mark.deductsVacation });
  }
  return byDate;
};

export interface CollectiveCount {
  /** Dias colectivos que le descuentan en el rango, aplicados o no. */
  deducted: number;
  /** De esos, los que RH aun no aplica. */
  pending: number;
}

/** Dias colectivos que descuentan (todos y los aun no aplicados), por colaborador, en el rango del semestre. */
export const loadCollectiveCounts = async (
  range: { start: string; end: string },
  employeeIds: number[] | null,
  db: Queryable = pool,
  assumeFixed?: ReadonlySet<string>,
): Promise<Map<number, CollectiveCount>> => {
  const evaluated = await evaluateCollective(range.start, range.end, employeeIds, db, assumeFixed);
  const counts = new Map<number, CollectiveCount>();
  for (const [id, days] of evaluated) {
    const deducts = days.filter((day) => day.outcome === 'deducts');
    if (deducts.length > 0) counts.set(id, { deducted: deducts.length, pending: deducts.filter((day) => !day.applied).length });
  }
  return counts;
};

/** Dias colectivos del año de un colaborador, para su ficha. */
export const loadEmployeeCollectiveDays = async (employeeId: number, year: number): Promise<EmployeeCollectiveYear> => {
  const days = (await evaluateCollective(`${year}-01-01`, `${year}-12-31`, [employeeId], pool)).get(employeeId) ?? [];
  const result: EmployeeCollectiveYear = { year, days, deducted_days: 0, pending_by_half: { 1: 0, 2: 0 } };
  for (const day of days) {
    if (day.outcome !== 'deducts') continue;
    result.deducted_days += 1;
    if (!day.applied) result.pending_by_half[day.half] += 1;
  }
  return result;
};
