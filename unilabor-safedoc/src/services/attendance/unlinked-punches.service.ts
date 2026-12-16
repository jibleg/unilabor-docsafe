import { withTransaction, type Queryable } from '../../utils/transaction';
import { insertAuditEvent } from '../audit.service';
import { conflict, notFound } from './attendance-errors';
import { getAttendanceSettings } from './attendance-settings.service';
import { recalculateRange } from './day-recalculation.service';
import { addDays } from './engine/time';
import { evaluateClockDrift, punchReviewReason, UNKNOWN_EMPLOYEE_REASON } from './punch-mapping';
import { instantToLocalDate, todayInZone } from './timezone';

/**
 * Checadas que llegaron del reloj antes de que el numero tuviera colaborador:
 * quedaron sin dueño. Las nuevas se vinculan solas al recibirse.
 */

interface LinkedRange {
  linked: number;
  from: Date | null;
  to: Date | null;
}

/**
 * Vincula al colaborador las checadas sin dueño de su numero. La hora y demas
 * datos no se tocan. La revision que solo pedia un colaborador queda resuelta,
 * salvo que ademas el reloj estuviera desfasado o checara con tarjeta o PIN. Dentro de una transaccion.
 */
export const linkPunchesOfNumber = async (db: Queryable, employeeId: number, maxDriftMinutes: number): Promise<LinkedRange> => {
  const employee = await db.query<{ number: string | null }>(
    `SELECT p.device_employee_number AS number FROM public.employees e
       LEFT JOIN attendance.employee_profiles p ON p.employee_id = e.id
      WHERE e.id = $1 FOR UPDATE OF e`,
    [employeeId],
  );
  if (!employee.rows[0]) return notFound('Colaborador no encontrado.');
  const { number } = employee.rows[0];
  if (!number) return conflict('El colaborador no tiene número de empleado.');

  const { rows } = await db.query<{ id: string; punched_at: Date; received_at: Date; review_status: string; review_reason: string | null; verification_method: string }>(
    `SELECT id::text AS id, verification_method, punched_at, received_at, review_status, review_reason
       FROM attendance.punches
      WHERE employee_id IS NULL AND UPPER(device_employee_number) = UPPER($1)
      ORDER BY punched_at FOR UPDATE`,
    [number],
  );
  if (rows.length === 0) return { linked: 0, from: null, to: null };

  const updates = rows.map((row) => {
    if (row.review_status !== 'pending' || row.review_reason !== UNKNOWN_EMPLOYEE_REASON) return row;
    const reason = punchReviewReason(row.verification_method, evaluateClockDrift(row.punched_at, row.received_at, maxDriftMinutes));
    return { ...row, review_status: reason ? 'pending' : 'none', review_reason: reason };
  });
  await db.query(
    `UPDATE attendance.punches p
        SET employee_id = $1, review_status = v.review_status, review_reason = v.review_reason
       FROM UNNEST($2::bigint[], $3::text[], $4::text[]) AS v(id, review_status, review_reason)
      WHERE p.id = v.id`,
    [employeeId, updates.map((row) => row.id), updates.map((row) => row.review_status), updates.map((row) => row.review_reason)],
  );
  return { linked: rows.length, from: rows[0]!.punched_at, to: rows[rows.length - 1]!.punched_at };
};

/** Vincula, recalcula los dias ya cerrados que abarcan y lo deja en la bitacora. */
export const linkEmployeePunches = async (employeeId: number, userId: string): Promise<{ linked: number; recalculated: boolean }> => {
  const settings = await getAttendanceSettings();
  const result = await withTransaction(async (client) => {
    const range = await linkPunchesOfNumber(client, employeeId, settings.clock_drift_max_min);
    if (range.from && range.to) {
      await insertAuditEvent(client, {
        user_id: userId,
        action: 'attendance_punches_linked_by_number',
        module_code: 'ATTENDANCE',
        entity_type: 'attendance_employee_profile',
        entity_id: employeeId,
        employee_id: employeeId,
        metadata: { linked: range.linked, from: range.from.toISOString(), to: range.to.toISOString() },
      });
    }
    return range;
  });
  if (!result.from || !result.to) return { linked: 0, recalculated: true };

  const from = addDays(instantToLocalDate(result.from, settings.timezone), -1);
  const lastDay = instantToLocalDate(result.to, settings.timezone);
  const yesterday = addDays(todayInZone(settings.timezone), -1);
  // Ya vinculadas: si el recalculo falla se avisa, para repetirlo desde Dias.
  const recalculated = await recalculateRange({ from, to: lastDay < yesterday ? lastDay : yesterday, employeeIds: [employeeId], origin: { cause: 'punch', userId, note: 'Checadas anteriores vinculadas' } }, { settings })
    .then(() => true)
    .catch((error) => {
      console.error(`[attendance] recalculo tras vincular al colaborador ${employeeId}:`, error);
      return false;
    });
  return { linked: result.linked, recalculated };
};

/** Subconsulta para la ficha: checadas sin dueño del numero `p.device_employee_number`. */
export const UNLINKED_PUNCHES_COUNT = `(SELECT COUNT(*)::int FROM attendance.punches up
  WHERE up.employee_id IS NULL AND UPPER(up.device_employee_number) = UPPER(p.device_employee_number))`;
