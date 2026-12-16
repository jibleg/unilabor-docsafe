import pool from '../../config/db';
import type { Queryable } from '../../utils/transaction';
import { getAttendanceSettings } from './attendance-settings.service';
import { addDays, dateToLocalMs, timeToMinutes, type DateString } from './engine/time';
import { listResultVersions, type ResultVersion } from './result-versions.service';
import { localMsToInstant } from './timezone';

/** Un dia de un colaborador: resultado, checadas que lo forman e historial. */

export interface DayPunch {
  id: number;
  punch_type: string | null;
  punched_at: string;
  source: string;
  verification_method: string;
  review_status: string;
  manual_justification: string | null;
}

export interface DayResultView {
  work_date: string;
  expected_start_time: string | null;
  expected_end_time: string | null;
  clock_in_at: string | null;
  clock_out_at: string | null;
  day_result: string;
  reason: string | null;
  incident_name: string | null;
  late_minutes: number;
  worked_hours: number | null;
  ordinary_hours: number | null;
  overtime_hours: number;
  unauthorized_hours: number;
  break_minutes: number | null;
  has_pending_review: boolean;
}

interface DayResultRow extends Omit<DayResultView, 'clock_in_at' | 'clock_out_at'> {
  clock_in_at: Date | null;
  clock_out_at: Date | null;
}

export const listDayResults = async (employeeId: number, from: DateString, to: DateString, db: Queryable = pool): Promise<DayResultView[]> => {
  const { rows } = await db.query<DayResultRow>(
    `SELECT d.work_date::text AS work_date, to_char(d.expected_start_time, 'HH24:MI') AS expected_start_time,
            to_char(d.expected_end_time, 'HH24:MI') AS expected_end_time, d.clock_in_at, d.clock_out_at, d.day_result,
            d.calculation_detail->>'reason' AS reason, t.name AS incident_name, d.late_minutes::int AS late_minutes,
            d.worked_hours::float8 AS worked_hours, d.ordinary_hours::float8 AS ordinary_hours, d.overtime_hours::float8 AS overtime_hours,
            d.unauthorized_hours::float8 AS unauthorized_hours, d.break_minutes::int AS break_minutes, d.has_pending_review
       FROM attendance.daily_results d
       LEFT JOIN attendance.incidents i ON i.id = d.incident_id
       LEFT JOIN attendance.incident_types t ON t.id = i.incident_type_id
      WHERE d.employee_id = $1 AND d.work_date BETWEEN $2::date AND $3::date
      ORDER BY d.work_date`,
    [employeeId, from, to],
  );
  return rows.map((row) => ({ ...row, clock_in_at: row.clock_in_at?.toISOString() ?? null, clock_out_at: row.clock_out_at?.toISOString() ?? null }));
};

export interface DayDetail {
  result: DayResultView | null;
  punches: DayPunch[];
  versions: ResultVersion[];
}

export const getDayDetail = async (employeeId: number, date: DateString, db: Queryable = pool): Promise<DayDetail> => {
  const settings = await getAttendanceSettings();
  const cutoff = timeToMinutes(settings.cutoff_time) * 60_000;
  const edge = (day: DateString): Date => localMsToInstant(dateToLocalMs(day) + cutoff, settings.timezone);
  const results = await listDayResults(employeeId, date, date, db);
  // Del corte del dia al del siguiente, mas la entrada y la salida que uso el calculo (turnos nocturnos).
  const punches = await db.query<Omit<DayPunch, 'punched_at'> & { punched_at: Date }>(
    `SELECT p.id::int AS id, p.punch_type, p.punched_at, p.source, p.verification_method, p.review_status, p.manual_justification
       FROM attendance.punches p
      WHERE p.employee_id = $1
        AND ((p.punched_at >= $2 AND p.punched_at < $3)
             OR p.id IN (SELECT UNNEST(ARRAY[(d.calculation_detail->>'clock_in_punch_id')::bigint, (d.calculation_detail->>'clock_out_punch_id')::bigint])
                           FROM attendance.daily_results d WHERE d.employee_id = $1 AND d.work_date = $4::date))
      ORDER BY p.punched_at, p.id`,
    [employeeId, edge(date), edge(addDays(date, 1)), date],
  );
  return {
    result: results[0] ?? null,
    punches: punches.rows.map((row) => ({ ...row, punched_at: row.punched_at.toISOString() })),
    versions: await listResultVersions(employeeId, date, db),
  };
};
