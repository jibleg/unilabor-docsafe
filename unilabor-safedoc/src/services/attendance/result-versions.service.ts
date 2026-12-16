import pool from '../../config/db';
import type { Queryable } from '../../utils/transaction';
import type { DateString } from './engine/time';

/**
 * Historial de los resultados diarios (attendance.daily_result_versions). Cada
 * vez que un resultado cambia se agrega una version; las anteriores no se tocan.
 */

export type RecalculationCause = 'nightly' | 'manual' | 'punch' | 'incident' | 'schedule' | 'holiday' | 'system';

export interface RecalculationOrigin {
  cause: RecalculationCause;
  userId?: string;
  note?: string;
}

/** Agrega una version a los dias cuyo resultado difiere de la ultima guardada. */
export const recordResultVersions = async (
  db: Queryable,
  input: { employeeIds: readonly number[]; from: DateString; to: DateString; origin: RecalculationOrigin },
): Promise<void> => {
  await db.query(
    `INSERT INTO attendance.daily_result_versions (employee_id, work_date, version, snapshot, cause, note, created_by_user_id)
     SELECT d.employee_id, d.work_date, COALESCE(v.version, 0) + 1, attendance.daily_result_snapshot(d), $4, $5, $6
       FROM attendance.daily_results d
       LEFT JOIN LATERAL (
         SELECT version, snapshot FROM attendance.daily_result_versions
          WHERE employee_id = d.employee_id AND work_date = d.work_date
          ORDER BY version DESC LIMIT 1) v ON TRUE
      WHERE d.employee_id = ANY($1::bigint[]) AND d.work_date BETWEEN $2::date AND $3::date
        AND v.snapshot IS DISTINCT FROM attendance.daily_result_snapshot(d)`,
    [input.employeeIds, input.from, input.to, input.origin.cause, input.origin.note ?? null, input.origin.userId ?? null],
  );
};

export interface ResultVersion {
  version: number;
  snapshot: Record<string, unknown>;
  cause: string;
  note: string | null;
  created_at: string;
  created_by_name: string | null;
  incident_name: string | null;
}

/** Versiones de un dia, de la mas reciente a la primera. */
export const listResultVersions = async (employeeId: number, date: DateString, db: Queryable = pool): Promise<ResultVersion[]> => {
  const { rows } = await db.query<Omit<ResultVersion, 'created_at'> & { created_at: Date }>(
    `SELECT v.version, v.snapshot, v.cause, v.note, v.created_at, u.full_name AS created_by_name, t.name AS incident_name
       FROM attendance.daily_result_versions v
       LEFT JOIN public.users u ON u.id = v.created_by_user_id
       LEFT JOIN attendance.incidents i ON i.id = (v.snapshot->>'incident_id')::bigint
       LEFT JOIN attendance.incident_types t ON t.id = i.incident_type_id
      WHERE v.employee_id = $1 AND v.work_date = $2::date
      ORDER BY v.version DESC`,
    [employeeId, date],
  );
  return rows.map((row) => ({ ...row, created_at: row.created_at.toISOString() }));
};
