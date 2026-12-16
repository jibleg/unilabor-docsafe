import { readdir, rm } from 'node:fs/promises';
import pool from '../../config/db';
import { withTransaction, type Queryable } from '../../utils/transaction';
import { insertAuditEvent } from '../audit.service';
import { conflict, notFound } from './attendance-errors';
import { getAttendanceSettings } from './attendance-settings.service';
import { getFacePhotosDir, resolveFacePhotoPath } from './face-photo-files';
import { getPunchPhotosDir } from './attendance-photos';
import { encryptStoredPhotos } from './photo-vault';
import { todayInZone } from './timezone';

/**
 * Conservacion: tras la baja corre un plazo (biometric_deletion_days) y RH confirma
 * la eliminacion de los biometricos. Es lo unico que se elimina: checadas, resultados
 * y bitacora se conservan siempre.
 */

export type RetentionState = 'waiting' | 'on_device' | 'due' | 'deleted';

export interface RetentionRow {
  employee_id: number;
  full_name: string;
  branch_name: string | null;
  terminated_on: string;
  due_on: string;
  state: RetentionState;
  deleted_at: string | null;
  deleted_by_name: string | null;
}

const ROWS_SQL = `
  SELECT p.employee_id::int AS employee_id, e.full_name, b.name AS branch_name, p.terminated_on::text AS terminated_on,
         COALESCE(d.due_on, p.terminated_on + $1::int)::text AS due_on,
         CASE WHEN d.id IS NOT NULL THEN 'deleted'
              WHEN EXISTS (SELECT 1 FROM attendance.employee_device_branches r
                            WHERE r.employee_id = p.employee_id AND r.synced_number IS NOT NULL) THEN 'on_device'
              WHEN p.terminated_on + $1::int > $2::date THEN 'waiting'
              ELSE 'due' END AS state,
         d.created_at AS deleted_at, u.full_name AS deleted_by_name
    FROM attendance.employee_profiles p
    JOIN public.employees e ON e.id = p.employee_id AND NOT e.is_active
    LEFT JOIN public.helpdesk_asset_units b ON b.id = e.branch_id
    LEFT JOIN attendance.biometric_deletions d ON d.employee_id = p.employee_id AND d.terminated_on = p.terminated_on
    LEFT JOIN public.users u ON u.id = d.deleted_by_user_id
   WHERE p.terminated_on IS NOT NULL
     AND (d.id IS NOT NULL OR p.face_photo_path IS NOT NULL
          OR EXISTS (SELECT 1 FROM attendance.employee_device_branches r WHERE r.employee_id = p.employee_id AND r.synced_number IS NOT NULL)
          OR EXISTS (SELECT 1 FROM attendance.agent_orders o WHERE o.employee_id = p.employee_id AND o.order_status = 'done'
                        AND o.order_type IN ('enroll_fingerprint', 'enroll_face', 'upload_face'))
          OR EXISTS (SELECT 1 FROM attendance.punches pu WHERE pu.employee_id = p.employee_id AND pu.verification_method IN ('face', 'fingerprint')))`;

const loadRows = async (db: Queryable, employeeId: number | null): Promise<RetentionRow[]> => {
  const settings = await getAttendanceSettings();
  const { rows } = await db.query<RetentionRow>(
    `${ROWS_SQL} AND ($3::bigint IS NULL OR p.employee_id = $3) ORDER BY (d.id IS NOT NULL), p.terminated_on, e.full_name`,
    [settings.biometric_deletion_days, todayInZone(settings.timezone), employeeId],
  );
  return rows;
};

/** Bajas con biometricos: pendientes primero. */
export const listRetention = async (db: Queryable = pool): Promise<{ deletion_days: number; rows: RetentionRow[] }> => ({
  deletion_days: (await getAttendanceSettings()).biometric_deletion_days,
  rows: await loadRows(db, null),
});

/** Elimina todas las versiones de la foto de rostro y deja constancia. Dentro de una transaccion. */
export const deleteBiometricsIn = async (db: Queryable, employeeId: number, reason: string, userId: string): Promise<RetentionRow> => {
  await db.query('SELECT 1 FROM attendance.employee_profiles WHERE employee_id = $1 FOR UPDATE', [employeeId]);
  const row = (await loadRows(db, employeeId))[0] ?? notFound('No hay biométricos de una baja que eliminar.');
  if (row.state === 'deleted') conflict('Sus biométricos ya se eliminaron.');
  if (row.state === 'on_device') conflict('Aún está dado de alta en un reloj. Espera a que se retire para eliminar sus biométricos.');
  if (row.state === 'waiting') conflict('El plazo para eliminar sus biométricos aún no se cumple.');

  const directory = resolveFacePhotoPath(String(employeeId))!;
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  await db.query(
    `INSERT INTO attendance.biometric_deletions (employee_id, terminated_on, due_on, face_files, reason, deleted_by_user_id)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [employeeId, row.terminated_on, row.due_on, files.length, reason, userId],
  );
  await db.query(
    `UPDATE attendance.employee_profiles
        SET face_photo_path = NULL, face_photo_updated_at = NULL, face_sync_status = 'not_applicable', face_sync_error = NULL
      WHERE employee_id = $1`,
    [employeeId],
  );
  await insertAuditEvent(db, {
    user_id: userId,
    action: 'attendance_biometrics_deleted',
    module_code: 'ATTENDANCE',
    entity_type: 'attendance_employee_profile',
    entity_id: employeeId,
    employee_id: employeeId,
    metadata: { terminated_on: row.terminated_on, due_on: row.due_on, face_files: files.length, reason },
  });
  // Al final: si algo de lo anterior falla, los archivos siguen ahi.
  await rm(directory, { recursive: true, force: true });
  return (await loadRows(db, employeeId))[0]!;
};

export const deleteBiometrics = (employeeId: number, reason: string, userId: string): Promise<RetentionRow> =>
  withTransaction((client) => deleteBiometricsIn(client, employeeId, reason, userId));

/** Cifra las fotos guardadas antes del cifrado. */
export const encryptLegacyPhotos = async (): Promise<number> =>
  (await encryptStoredPhotos(getFacePhotosDir())) + (await encryptStoredPhotos(getPunchPhotosDir()));
