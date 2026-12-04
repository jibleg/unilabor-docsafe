import pool from '../../../config/db';
import { addDays } from '../engine/time';
import { semesterRange } from '../engine/vacation-rules';
import { attendanceToday } from '../vacation-periods.service';
import { getWorkingDaySet } from '../working-days.service';
import { listEmployeesForSemester, type EmployeesFilter } from './dashboard.service';
import { getSemester } from './semesters.service';
import { loadYearSummaries, type YearSemesterSummary } from './year-summary.service';

/**
 * Tarjeta de días: vista horizontal de las vacaciones del año de cada
 * colaborador, una casilla por día de su cupo (como el tablero del sistema
 * anterior). Cada día ocupado es gozado (ya pasó), programado (aprobado, aún no
 * llega) o en análisis (solicitud sin resolver); el resto del cupo queda
 * disponible. Los días de descanso concedido (colectivos que otorga el DG o a
 * quien aún no tiene derecho) no ocupan casilla: van aparte.
 * Solo lectura; los cupos y totales salen de la misma fuente que «Colaboradores».
 */

export type DayCardStatus = 'used' | 'scheduled' | 'pending';

export interface DayCardDay {
  date: string;
  status: DayCardStatus;
  /** Días que representa la casilla (0.5 en medio día). */
  amount: number;
  folio: string | null;
  request_id: number | null;
}

export interface DayCardSemester extends Pick<
  YearSemesterSummary,
  'half' | 'label' | 'projected' | 'eligible' | 'annual_entitlement' | 'quota_days' | 'carried_in_days' | 'adjustment_days' | 'transfer_days' | 'used_days' | 'pending_days' | 'available_days'
> {
  days: DayCardDay[];
}

export interface DayCardRow {
  employee_id: number;
  full_name: string;
  employee_code: string;
  hire_date: string | null;
  branch_name: string | null;
  position: string | null;
  semesters: DayCardSemester[];
  /** Descanso concedido (no descuenta): fechas y motivo. */
  rest_days: Array<{ date: string; reason: string | null }>;
  year_used: number;
  year_pending: number;
  year_available: number;
}

interface IncidentRow {
  employee_id: string;
  start_date: string;
  end_date: string;
  days: number | null;
  code: string;
  reason: string | null;
  folio: string | null;
  request_id: string | null;
}

const datesBetween = (from: string, to: string): string[] => {
  const result: string[] = [];
  for (let date = from; date <= to && result.length < 400; date = addDays(date, 1)) result.push(date);
  return result;
};

/** Fechas laborables de una incidencia de varios días; sin turno, las primeras N fechas del rango. */
const incidentDates = async (row: IncidentRow, from: string, to: string, working: () => Promise<Set<string>>): Promise<string[]> => {
  const start = row.start_date < from ? from : row.start_date;
  const end = row.end_date > to ? to : row.end_date;
  if (start === end) return [start];
  const all = datesBetween(start, end);
  const set = await working();
  const onShift = all.filter((date) => set.has(date));
  if (onShift.length > 0) return onShift;
  return all.slice(0, Math.max(1, Math.ceil(row.days ?? all.length)));
};

const loadDays = async (employeeIds: number[], year: number) => {
  const from = semesterRange(year, 1).start;
  const to = semesterRange(year, 2).end;
  const today = await attendanceToday();
  const days = new Map<number, DayCardDay[]>();
  const rest = new Map<number, DayCardRow['rest_days']>();
  if (employeeIds.length === 0) return { days, rest };

  const incidents = await pool.query<IncidentRow>(
    `SELECT i.employee_id::text, i.start_date::text, i.end_date::text, i.days::float8, t.code, i.reason,
            r.folio, r.id::text AS request_id
       FROM attendance.incidents i
       JOIN attendance.incident_types t ON t.id = i.incident_type_id
       LEFT JOIN attendance.vacation_requests r ON r.id = i.vacation_request_id
      WHERE i.employee_id = ANY($1::bigint[]) AND i.incident_status = 'authorized'
        AND (t.deducts_vacation OR t.code = 'company_rest') AND NOT t.is_hourly
        AND i.start_date <= $3::date AND i.end_date >= $2::date
      ORDER BY i.start_date`,
    [employeeIds, from, to],
  );
  const workingCache = new Map<number, Promise<Set<string>>>();
  const workingOf = (employeeId: number) => () => {
    if (!workingCache.has(employeeId)) workingCache.set(employeeId, getWorkingDaySet(employeeId, from, to));
    return workingCache.get(employeeId)!;
  };
  for (const row of incidents.rows) {
    const employeeId = Number(row.employee_id);
    const dates = await incidentDates(row, from, to, workingOf(employeeId));
    if (row.code === 'company_rest') {
      const list = rest.get(employeeId) ?? [];
      dates.forEach((date) => list.push({ date, reason: row.reason }));
      rest.set(employeeId, list);
      continue;
    }
    const single = dates.length === 1 && row.start_date === row.end_date;
    const list = days.get(employeeId) ?? [];
    dates.forEach((date) =>
      list.push({
        date,
        status: date < today ? 'used' : 'scheduled',
        amount: single ? Math.min(1, row.days ?? 1) : 1,
        folio: row.folio,
        request_id: row.request_id ? Number(row.request_id) : null,
      }),
    );
    days.set(employeeId, list);
  }

  const pending = await pool.query<{ employee_id: string; day_date: string; folio: string | null; request_id: string }>(
    `SELECT r.employee_id::text, d.day_date::text, r.folio, r.id::text AS request_id
       FROM attendance.vacation_request_days d
       JOIN attendance.vacation_requests r ON r.id = d.request_id
      WHERE r.employee_id = ANY($1::bigint[]) AND r.status = 'submitted' AND d.operation = 'add' AND d.is_working_day
        AND d.day_date BETWEEN $2::date AND $3::date
      ORDER BY d.day_date`,
    [employeeIds, from, to],
  );
  for (const row of pending.rows) {
    const employeeId = Number(row.employee_id);
    const list = days.get(employeeId) ?? [];
    // Un dia ya aprobado no se repite como en analisis (p. ej. una solicitud de cambio).
    if (list.some((day) => day.date === row.day_date && day.status !== 'pending')) continue;
    list.push({ date: row.day_date, status: 'pending', amount: 1, folio: row.folio, request_id: Number(row.request_id) });
    days.set(employeeId, list);
  }
  for (const list of days.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  for (const list of rest.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  return { days, rest };
};

const halfOf = (date: string): 1 | 2 => (Number(date.slice(5, 7)) <= 6 ? 1 : 2);

export const listDayCards = async (filter: Omit<EmployeesFilter, 'onlyWithoutRequest'>) => {
  const semester = await getSemester(filter.semesterId);
  const base = await listEmployeesForSemester({ ...filter, onlyWithoutRequest: false });
  const ids = base.data.map((row) => row.employee_id);
  const [years, loaded] = await Promise.all([loadYearSummaries(semester.year), loadDays(ids, semester.year)]);
  const data: DayCardRow[] = base.data.map((row) => {
    const year = years.get(row.employee_id);
    const days = loaded.days.get(row.employee_id) ?? [];
    const semesters: DayCardSemester[] = (year?.semesters ?? []).map((item) => ({
      half: item.half,
      label: item.label,
      projected: item.projected,
      eligible: item.eligible,
      annual_entitlement: item.annual_entitlement,
      quota_days: item.quota_days,
      carried_in_days: item.carried_in_days,
      adjustment_days: item.adjustment_days,
      transfer_days: item.transfer_days,
      used_days: item.used_days,
      pending_days: item.pending_days,
      available_days: item.available_days,
      days: days.filter((day) => halfOf(day.date) === item.half),
    }));
    return {
      employee_id: row.employee_id,
      full_name: row.full_name,
      employee_code: row.employee_code,
      hire_date: row.hire_date,
      branch_name: row.branch_name,
      position: row.position,
      semesters,
      rest_days: loaded.rest.get(row.employee_id) ?? [],
      year_used: year?.used_days ?? 0,
      year_pending: year?.pending_days ?? 0,
      year_available: year?.available_days ?? 0,
    };
  });
  return { year: semester.year, data, pagination: base.pagination };
};
