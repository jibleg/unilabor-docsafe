import pool from '../../config/db';
import type { Queryable } from '../../utils/transaction';
import { getAttendanceSettings } from './attendance-settings.service';
import { listWorkingDays, type WorkingDaysInput } from './engine/vacations';
import type { EngineAssignment, EngineShift } from './engine/schedule';
import { addDays } from './engine/time';

/**
 * Dias laborables de un rango para un colaborador: carga programacion y
 * festivos y delega el conteo al motor puro (engine/vacations.ts).
 */

interface ShiftRow {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  shift_type: string;
  is_active: boolean;
}

interface AssignmentRow {
  id: string;
  shift_id: string | null;
  start_date: string;
  end_date: string | null;
  repeats_weekly: boolean;
  week_interval: number;
  weekdays: number[];
}

const ASSIGNMENT_COLUMNS = `id::text, employee_id::text, shift_id::text, start_date::text, end_date::text, repeats_weekly, week_interval, weekdays::int[] AS weekdays`;

const toEngineAssignment = (row: AssignmentRow): EngineAssignment => ({
  id: Number(row.id),
  shiftId: row.shift_id === null ? null : Number(row.shift_id),
  startDate: row.start_date,
  endDate: row.end_date,
  repeatsWeekly: row.repeats_weekly,
  weekInterval: row.week_interval,
  weekdays: row.weekdays,
});

/** Turnos y festivos del rango: lo comun a todos los colaboradores. */
const loadCalendarBasis = async (from: string, to: string, db: Queryable) => {
  const [settings, shifts, holidays] = await Promise.all([
    getAttendanceSettings(),
    db.query<ShiftRow>(
      `SELECT id::text, name, to_char(start_time, 'HH24:MI') AS start_time, to_char(end_time, 'HH24:MI') AS end_time,
              break_minutes, shift_type, is_active
         FROM attendance.shifts`,
    ),
    db.query<{ holiday_date: string }>(
      `SELECT holiday_date::text FROM attendance.holidays
        WHERE is_active AND holiday_date BETWEEN $1::date AND $2::date`,
      [from, to],
    ),
  ]);
  const shiftsById = new Map<number, EngineShift>(
    shifts.rows.map((row) => [
      Number(row.id),
      {
        id: Number(row.id),
        name: row.name,
        startTime: row.start_time,
        endTime: row.end_time,
        breakMinutes: row.break_minutes,
        flexible: row.shift_type === 'flexible',
        isActive: row.is_active,
      },
    ]),
  );
  return {
    shiftsById,
    holidays: new Set(holidays.rows.map((row) => row.holiday_date)),
    weekStart: settings.week_start,
    defaultWorkdays: settings.default_workdays,
  };
};

// Margen de una semana a cada lado: la semana del primer/ultimo dia puede empezar antes o terminar despues.
const assignmentWindow = (from: string, to: string): [string, string] => [addDays(from, -7), addDays(to, 7)];

const loadWorkingDaysInput = async (
  employeeId: number,
  from: string,
  to: string,
  db: Queryable,
): Promise<WorkingDaysInput> => {
  const [windowStart, windowEnd] = assignmentWindow(from, to);
  const [basis, assignments] = await Promise.all([
    loadCalendarBasis(from, to, db),
    db.query<AssignmentRow>(
      `SELECT ${ASSIGNMENT_COLUMNS} FROM attendance.shift_assignments
        WHERE employee_id = $1 AND start_date <= $3::date AND (end_date IS NULL OR end_date >= $2::date)`,
      [employeeId, windowStart, windowEnd],
    ),
  ]);
  return { from, to, assignments: assignments.rows.map(toEngineAssignment), ...basis };
};

/** Fechas laborables de varios colaboradores en el rango (mismas reglas que getWorkingDaySet, en pocas consultas). */
export const getWorkingDaySets = async (
  employeeIds: number[],
  from: string,
  to: string,
  db: Queryable = pool,
): Promise<Map<number, Set<string>>> => {
  const result = new Map<number, Set<string>>();
  if (employeeIds.length === 0 || to < from) return result;
  const [windowStart, windowEnd] = assignmentWindow(from, to);
  const [basis, assignments] = await Promise.all([
    loadCalendarBasis(from, to, db),
    db.query<AssignmentRow & { employee_id: string }>(
      `SELECT ${ASSIGNMENT_COLUMNS} FROM attendance.shift_assignments
        WHERE employee_id = ANY($1::bigint[]) AND start_date <= $3::date AND (end_date IS NULL OR end_date >= $2::date)`,
      [employeeIds, windowStart, windowEnd],
    ),
  ]);
  const byEmployee = new Map<number, EngineAssignment[]>();
  for (const row of assignments.rows) {
    const list = byEmployee.get(Number(row.employee_id)) ?? [];
    list.push(toEngineAssignment(row));
    byEmployee.set(Number(row.employee_id), list);
  }
  for (const id of employeeIds) {
    result.set(id, new Set(listWorkingDays({ from, to, assignments: byEmployee.get(id) ?? [], ...basis })));
  }
  return result;
};

export const getWorkingDays = async (
  employeeId: number,
  from: string,
  to: string,
  db: Queryable = pool,
): Promise<number> => {
  if (to < from) return 0;
  return listWorkingDays(await loadWorkingDaysInput(employeeId, from, to, db)).length;
};

/** Fechas laborables (con turno y sin festivo) del colaborador en el rango. */
export const getWorkingDaySet = async (
  employeeId: number,
  from: string,
  to: string,
  db: Queryable = pool,
): Promise<Set<string>> => {
  if (to < from) return new Set();
  return new Set(listWorkingDays(await loadWorkingDaysInput(employeeId, from, to, db)));
};

/** El colaborador tiene alguna asignacion de turno vigente en el rango (si no, se usa el supuesto del parametro default_workdays). */
export const hasScheduleInRange = async (employeeId: number, from: string, to: string, db: Queryable = pool): Promise<boolean> => {
  const { rows } = await db.query(
    `SELECT 1 FROM attendance.shift_assignments
      WHERE employee_id = $1 AND start_date <= $3::date AND (end_date IS NULL OR end_date >= $2::date) LIMIT 1`,
    [employeeId, from, to],
  );
  return rows.length > 0;
};
