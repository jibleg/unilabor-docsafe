import pool from '../../../config/db';
import { withTransaction } from '../../../utils/transaction';
import { conflict } from '../attendance-errors';
import { aniosCumplidos } from '../engine/vacations';
import { markApplies, normalizePositionKey } from '../engine/vacation-rules';
import { getWorkingDaySet } from '../working-days.service';
import { applyEffects, createVacationIncidents, loadTypeIds, type AffectedRange } from './apply.service';
import { listCalendarMarks } from './calendar.service';
import { loadEmployeeVacationDays } from './context.service';
import { notifyMany, type NoticeInput } from './notices.service';
import { getSemester } from './semesters.service';

/**
 * Dias colectivos del semestre (Semana Santa, 24 y 31 de diciembre: el
 * laboratorio no abre). A cada colaborador activo se le registran los que caen
 * en sus dias laborables:
 *   - dia que NO descuenta (otorgado por el DG, p. ej. 24 y 31 de diciembre):
 *     Descanso concedido para todos;
 *   - dia que descuenta: Vacaciones si ya cumplio un anio de servicio en esa
 *     fecha, o Descanso concedido si aun no.
 * Idempotente: los dias ya aplicados no se repiten.
 */

/** Que pasa con un dia colectivo para un colaborador (misma regla al aplicar y en su ficha). */
export type CollectiveOutcome = 'deducts' | 'granted' | 'no_seniority' | 'not_working';

export const classifyCollectiveDay = (input: { date: string; working: boolean; granted: boolean; hireDate: string | null }): CollectiveOutcome => {
  if (!input.working) return 'not_working';
  if (input.granted) return 'granted';
  const seniority = input.hireDate ? aniosCumplidos(input.hireDate, input.date) : 0;
  return seniority >= 1 ? 'deducts' : 'no_seniority';
};

export interface CollectiveSummary {
  employees: number;
  vacation_days: number;
  company_rest_days: number;
  /** Dias otorgados por el DG sin descontar (incluidos en company_rest_days). */
  granted_days: number;
  skipped_existing: number;
}

export const applyCollectiveDays = async (semesterId: number, userId: string): Promise<CollectiveSummary> => {
  const semester = await getSemester(semesterId);
  const marks = (await listCalendarMarks(semester.start_date, semester.end_date)).filter((mark) => mark.kind === 'collective');
  if (marks.length === 0) conflict('El semestre no tiene dias colectivos en el catalogo.');
  const employees = await pool.query<{ id: string; hire_date: string | null; branch_id: string | null; position_code: string | null }>(
    `SELECT e.id::text, e.hire_date::text AS hire_date, e.branch_id::text, pp.code AS position_code
       FROM public.employees e LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id
      WHERE e.is_active ORDER BY e.id`,
  );
  const summary: CollectiveSummary = { employees: 0, vacation_days: 0, company_rest_days: 0, granted_days: 0, skipped_existing: 0 };
  // Un dia deja de descontar si alguna de sus marcas colectivas activas lo indica.
  const grantedByDg = new Set(marks.filter((mark) => !mark.deductsVacation).map((mark) => mark.date));
  const ranges: AffectedRange[] = [];
  const notices: NoticeInput[] = [];
  const first = marks[0]!.date;
  const last = marks[marks.length - 1]!.date;

  for (const employee of employees.rows) {
    const employeeId = Number(employee.id);
    const branchId = employee.branch_id === null ? null : Number(employee.branch_id);
    const positionKey = normalizePositionKey(employee.position_code);
    const dates = [...new Set(marks.filter((mark) => markApplies(mark, positionKey, branchId)).map((mark) => mark.date))].sort();
    if (dates.length === 0) continue;
    const [working, existing] = await Promise.all([
      getWorkingDaySet(employeeId, first, last),
      loadEmployeeVacationDays(employeeId, first, last),
    ]);
    const vacationDates: string[] = [];
    const restDates: string[] = [];
    const grantedDates: string[] = [];
    for (const date of dates) {
      if (!working.has(date)) continue;
      if (existing.collective.has(date) || existing.approved.has(date)) {
        summary.skipped_existing += 1;
        continue;
      }
      const outcome = classifyCollectiveDay({ date, working: true, granted: grantedByDg.has(date), hireDate: employee.hire_date });
      (outcome === 'granted' ? grantedDates : outcome === 'deducts' ? vacationDates : restDates).push(date);
    }
    if (vacationDates.length === 0 && restDates.length === 0 && grantedDates.length === 0) continue;

    await withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(7102, $1::int)', [employeeId]);
      const types = await loadTypeIds(client);
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO attendance.vacation_requests
           (employee_id, semester_id, kind, status, submitted_by_user_id, reason, requested_days, approved_days,
            resolved_by_user_id, resolved_at, resolution_notes)
         VALUES ($1, $2, 'collective', 'applied', $3, 'Dias colectivos del semestre', $4, $4, $3, NOW(), 'Aplicados por RH')
         RETURNING id::text`,
        [employeeId, semesterId, userId, vacationDates.length],
      );
      const requestId = Number(rows[0]?.id);
      const all = [...vacationDates, ...restDates, ...grantedDates].sort();
      await client.query(
        `INSERT INTO attendance.vacation_request_days (request_id, day_date, operation, is_working_day, decision)
         SELECT $1, d, 'add', TRUE, 'approved' FROM unnest($2::date[]) AS d`,
        [requestId, all],
      );
      await createVacationIncidents(client, {
        employeeId, requestId, typeId: types.vacation, dates: vacationDates, userId, reason: 'Dias colectivos', notes: 'Laboratorio cerrado',
      });
      await createVacationIncidents(client, {
        employeeId, requestId, typeId: types.companyRest, dates: restDates, userId, reason: 'Dias colectivos (sin derecho aun)',
        notes: 'Descanso concedido: aun no cumple un anio de servicio',
      });
      await createVacationIncidents(client, {
        employeeId, requestId, typeId: types.companyRest, dates: grantedDates, userId, reason: 'Dias colectivos otorgados por la Direccion General',
        notes: 'Descanso concedido por la Direccion General: no descuenta vacaciones',
      });
      ranges.push({ employeeId, from: all[0]!, to: all[all.length - 1]! });
    });
    summary.employees += 1;
    summary.vacation_days += vacationDates.length;
    summary.company_rest_days += restDates.length + grantedDates.length;
    summary.granted_days += grantedDates.length;
    const list = (dates: string[]) => dates.map((date) => date.split('-').reverse().join('/')).join(', ');
    notices.push({
      employeeId,
      semesterId,
      kind: 'collective_applied',
      title: 'Días colectivos de vacaciones',
      body:
        (vacationDates.length ? `Se registraron como vacaciones los días colectivos ${list(vacationDates)} (el laboratorio no abre).` : '') +
        (restDates.length ? ` Los días ${list(restDates)} son descanso concedido: no se descuentan porque aún no cumples un año de servicio.` : '') +
        (grantedDates.length ? ` Los días ${list(grantedDates)} los otorga la Dirección General como descanso: no se descuentan de tus vacaciones.` : ''),
    });
  }
  await pool.query('UPDATE attendance.vacation_semesters SET collective_applied_at = NOW(), updated_at = NOW() WHERE id = $1', [semesterId]);
  await applyEffects(ranges);
  await notifyMany(notices);
  return summary;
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
  /** De esos, los que RH aun no aplica, por semestre (se restaran del cupo al aplicarlos). */
  pending_by_half: { 1: number; 2: number };
}

/**
 * Dias colectivos del año (Semana Santa, 24 y 31 de diciembre) tal como le
 * aplican a un colaborador: si descuentan de sus vacaciones, si los otorga el
 * DG, si aun no cumple un año o si no labora ese dia; y si ya estan registrados.
 */
export const loadEmployeeCollectiveDays = async (employeeId: number, year: number): Promise<EmployeeCollectiveYear> => {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const marks = (await listCalendarMarks(from, to)).filter((mark) => mark.kind === 'collective');
  const result: EmployeeCollectiveYear = { year, days: [], deducted_days: 0, pending_by_half: { 1: 0, 2: 0 } };
  if (marks.length === 0) return result;
  const { rows } = await pool.query<{ hire_date: string | null; branch_id: string | null; position_code: string | null }>(
    `SELECT e.hire_date::text AS hire_date, e.branch_id::text, pp.code AS position_code
       FROM public.employees e LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id
      WHERE e.id = $1`,
    [employeeId],
  );
  const employee = rows[0];
  if (!employee) return result;
  const branchId = employee.branch_id === null ? null : Number(employee.branch_id);
  const positionKey = normalizePositionKey(employee.position_code);
  const applicable = marks.filter((mark) => markApplies(mark, positionKey, branchId));
  if (applicable.length === 0) return result;
  const first = applicable[0]!.date;
  const last = applicable[applicable.length - 1]!.date;
  const [working, existing] = await Promise.all([getWorkingDaySet(employeeId, first, last), loadEmployeeVacationDays(employeeId, first, last)]);
  const byDate = new Map<string, { label: string; granted: boolean }>();
  for (const mark of applicable) {
    const prev = byDate.get(mark.date);
    // Igual que al aplicar: el dia deja de descontar si alguna de sus marcas lo indica.
    byDate.set(mark.date, { label: prev?.label ?? mark.label, granted: (prev?.granted ?? false) || !mark.deductsVacation });
  }
  for (const [date, mark] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const outcome = classifyCollectiveDay({ date, working: working.has(date), granted: mark.granted, hireDate: employee.hire_date });
    const applied = existing.collective.has(date) || existing.approved.has(date);
    const half: 1 | 2 = Number(date.slice(5, 7)) <= 6 ? 1 : 2;
    result.days.push({ date, label: mark.label, half, outcome, applied });
    if (outcome === 'deducts') {
      result.deducted_days += 1;
      if (!applied) result.pending_by_half[half] += 1;
    }
  }
  return result;
};
