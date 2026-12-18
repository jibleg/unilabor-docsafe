import type { z } from 'zod';
import type { noticeEnforcementSchema, publishNoticeSchema } from '../../schemas/attendance/privacy-notice.schema';
import { withdrawConsent } from '../../services/attendance/biometric-consent.service';
import { getAttendanceEmployee } from '../../services/attendance/employee-profiles.service';
import { getNoticeAdminView, publishNotice, setNoticeEnforcement, withdrawNotice } from '../../services/attendance/privacy-notice.service';
import { withTransaction } from '../../utils/transaction';
import { audit, handle, idParam, userIdOf } from './vacation-http';

/** Administracion del aviso de privacidad (Parametros · Privacidad). */

export const getPrivacyNotice = handle('No se pudo cargar el aviso de privacidad', async (_req, res) => {
  res.json(await getNoticeAdminView());
});

export const publishPrivacyNotice = handle('No se pudo publicar el aviso de privacidad', async (req, res) => {
  const body = req.body as z.infer<typeof publishNoticeSchema>;
  const notice = await withTransaction((client) => publishNotice({ title: body.title, body: body.body, enforcedFrom: body.enforced_from, userId: userIdOf(req) }, client));
  audit(req, 'attendance_privacy_notice_published', { type: 'attendance_privacy_notice', id: notice.id }, {
    version: notice.version,
    enforced_from: notice.enforced_from,
  });
  res.status(201).json(await getNoticeAdminView());
});

export const setPrivacyNoticeEnforcement = handle('No se pudo cambiar el bloqueo', async (req, res) => {
  const body = req.body as z.infer<typeof noticeEnforcementSchema>;
  const notice = await setNoticeEnforcement(body.enforced_from);
  audit(req, 'attendance_privacy_notice_enforcement_changed', { type: 'attendance_privacy_notice', id: notice.id }, {
    version: notice.version,
    enforced_from: body.enforced_from,
  });
  res.json(await getNoticeAdminView());
});

export const withdrawPrivacyNotice = handle('No se pudo retirar el aviso de privacidad', async (req, res) => {
  const notice = await withdrawNotice(userIdOf(req));
  audit(req, 'attendance_privacy_notice_withdrawn', { type: 'attendance_privacy_notice', id: notice.id }, { version: notice.version });
  res.json(await getNoticeAdminView());
});

/** RH registra que un colaborador activo retiro su consentimiento biometrico. */
export const withdrawBiometricConsent = handle('No se pudo registrar el retiro', async (req, res) => {
  const employeeId = idParam(req);
  await withdrawConsent(employeeId, (req.body as { reason: string }).reason, userIdOf(req));
  res.json({ employee: await getAttendanceEmployee(employeeId) });
});
