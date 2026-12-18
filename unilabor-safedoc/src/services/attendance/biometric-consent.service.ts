import { createHash } from 'crypto';
import pool from '../../config/db';
import { writeSignaturePng } from '../../utils/signature-image';
import { withTransaction, type Queryable } from '../../utils/transaction';
import { insertAuditEvent } from '../audit.service';
import { conflict, notFound } from './attendance-errors';
import { triggerEmployeeDeviceSync } from './device-reconcile.service';
import { refreshSyncSummary } from './device-sync-summary';
import { listFaceFiles, removeFaceFiles } from './face-photo-files';
import type { PrivacyNotice } from './privacy-notice.service';

/**
 * Consentimiento biometrico de un colaborador ACTIVO. RH registra el retiro: se elimina su foto de
 * rostro y se le quita de los relojes. Solo el colaborador, con su firma, vuelve a autorizarlo.
 * Sus checadas se conservan. Tras la baja aplica el plazo de retention.service.
 */

const CANCELLED = 'Cancelada: el colaborador retiró su consentimiento';

/** Registra el retiro. Dentro de una transaccion; la baja en el reloj se encola despues. */
export const withdrawConsentIn = async (db: Queryable, employeeId: number, reason: string, userId: string): Promise<void> => {
  const employee = (await db.query<{ is_active: boolean }>('SELECT is_active FROM public.employees WHERE id = $1', [employeeId])).rows[0]
    ?? notFound('Colaborador no encontrado.');
  if (!employee.is_active) conflict('El colaborador causó baja: elimina sus biométricos en Parámetros → Conservación.');
  await db.query('INSERT INTO attendance.employee_profiles (employee_id) VALUES ($1) ON CONFLICT (employee_id) DO NOTHING', [employeeId]);
  const { rows } = await db.query<{ withdrawn: boolean }>(
    'SELECT (biometrics_withdrawn_at IS NOT NULL) AS withdrawn FROM attendance.employee_profiles WHERE employee_id = $1 FOR UPDATE',
    [employeeId],
  );
  if (rows[0]?.withdrawn) conflict('Su consentimiento ya está retirado.');

  const faceFiles = (await listFaceFiles(employeeId)).length;
  await db.query(
    `INSERT INTO attendance.biometric_consent_events (employee_id, event, reason, face_files, user_id) VALUES ($1, 'withdrawn', $2, $3, $4)`,
    [employeeId, reason, faceFiles, userId],
  );
  await db.query(
    `UPDATE attendance.employee_profiles
        SET biometrics_withdrawn_at = NOW(), face_photo_path = NULL, face_photo_updated_at = NULL
      WHERE employee_id = $1`,
    [employeeId],
  );
  await db.query(
    `UPDATE attendance.employee_device_branches SET face_sync_status = 'not_applicable', face_sync_error = NULL WHERE employee_id = $1`,
    [employeeId],
  );
  // Altas, fotos y capturas que el reloj aun no toma ya no deben llegarle.
  await db.query(
    `UPDATE attendance.agent_orders SET order_status = 'error', error_message = $2, finished_at = NOW()
      WHERE employee_id = $1 AND order_status = 'pending'
        AND order_type IN ('sync_person', 'upload_face', 'enroll_face', 'enroll_fingerprint')`,
    [employeeId, CANCELLED],
  );
  await refreshSyncSummary(db, [employeeId]);
  await insertAuditEvent(db, {
    user_id: userId,
    action: 'attendance_biometric_consent_withdrawn',
    module_code: 'ATTENDANCE',
    entity_type: 'attendance_employee_profile',
    entity_id: employeeId,
    employee_id: employeeId,
    metadata: { reason, face_files: faceFiles },
  });
  // Al final: si algo de lo anterior falla, los archivos siguen ahi.
  await removeFaceFiles(employeeId);
};

export const withdrawConsent = async (employeeId: number, reason: string, userId: string): Promise<void> => {
  await withTransaction((client) => withdrawConsentIn(client, employeeId, reason, userId));
  await triggerEmployeeDeviceSync([employeeId], userId);
};

export interface GrantConsentInput {
  employeeId: number;
  userId: string;
  signaturePng: Buffer;
  ip: string | null;
}

/** El colaborador vuelve a autorizar con su firma, sobre el aviso vigente que ya firmo. */
export const grantConsentIn = async (input: GrantConsentInput, db: Queryable): Promise<void> => {
  const { rows } = await db.query<{ withdrawn: boolean }>(
    'SELECT (biometrics_withdrawn_at IS NOT NULL) AS withdrawn FROM attendance.employee_profiles WHERE employee_id = $1 FOR UPDATE',
    [input.employeeId],
  );
  if (!rows[0]?.withdrawn) conflict('Tu consentimiento ya está vigente.');
  const signed = await db.query<{ id: string }>(
    `SELECT n.id FROM attendance.privacy_notices n
       JOIN attendance.privacy_notice_signatures s ON s.notice_id = n.id AND s.employee_id = $1
      WHERE n.withdrawn_at IS NULL`,
    [input.employeeId],
  );
  const noticeId = signed.rows[0]?.id ?? conflict('Primero lee y firma el aviso de privacidad vigente.');
  await db.query(
    `INSERT INTO attendance.biometric_consent_events (employee_id, event, notice_id, signature_path, signature_sha256, ip_address, user_id)
     VALUES ($1, 'granted', $2, $3, $4, $5, $6)`,
    [
      input.employeeId, noticeId, writeSignaturePng(input.signaturePng, 'PRIV'),
      createHash('sha256').update(input.signaturePng).digest('hex'), input.ip, input.userId,
    ],
  );
  await db.query('UPDATE attendance.employee_profiles SET biometrics_withdrawn_at = NULL WHERE employee_id = $1', [input.employeeId]);
};

export const grantConsent = async (input: GrantConsentInput): Promise<void> => {
  await withTransaction((client) => grantConsentIn(input, client));
  await triggerEmployeeDeviceSync([input.employeeId], input.userId);
};

export interface MyPrivacy {
  /** Ultimo aviso que firmo; null = no ha firmado ninguno. */
  signed_at: string | null;
  biometrics_withdrawn_at: string | null;
}

/** Resumen ligero para Mis vacaciones (sin el texto del aviso). */
export const getMyPrivacy = async (employeeId: number, db: Queryable = pool): Promise<MyPrivacy> => {
  const { rows } = await db.query<MyPrivacy>(
    `SELECT (SELECT MAX(s.signed_at) FROM attendance.privacy_notice_signatures s WHERE s.employee_id = $1) AS signed_at,
            (SELECT p.biometrics_withdrawn_at FROM attendance.employee_profiles p WHERE p.employee_id = $1) AS biometrics_withdrawn_at`,
    [employeeId],
  );
  return rows[0] as MyPrivacy;
};

export interface MySignedNotice extends Pick<PrivacyNotice, 'id' | 'version' | 'title' | 'body'> {
  signed_at: string;
  /** false = ya hay otra version (o se retiro). */
  is_current: boolean;
}

/** El ultimo aviso que firmo el colaborador, tal como lo leyo. */
export const getMySignedNotice = async (employeeId: number, db: Queryable = pool): Promise<MySignedNotice> => {
  const { rows } = await db.query<MySignedNotice>(
    `SELECT n.id::int AS id, n.version, n.title, n.body, s.signed_at, (n.withdrawn_at IS NULL) AS is_current
       FROM attendance.privacy_notice_signatures s JOIN attendance.privacy_notices n ON n.id = s.notice_id
      WHERE s.employee_id = $1 ORDER BY n.version DESC LIMIT 1`,
    [employeeId],
  );
  return rows[0] ?? notFound('Aún no firmas un aviso de privacidad.');
};
