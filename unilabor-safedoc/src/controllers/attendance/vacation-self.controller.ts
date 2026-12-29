import type { Request } from 'express';
import pool from '../../config/db';
import { decodeSignaturePng } from '../../utils/signature-image';
import { AttendanceError, invalid } from '../../services/attendance/attendance-errors';
import { getMyPrivacy, getMySignedNotice, grantConsent } from '../../services/attendance/biometric-consent.service';
import { dailyLimitLevel, markApplies, selfVisibleSemesters } from '../../services/attendance/engine/vacation-rules';
import { getPendingNotice, signNotice } from '../../services/attendance/privacy-notice.service';
import { getWorkingDaySet } from '../../services/attendance/working-days.service';
import { attendanceToday } from '../../services/attendance/vacation-periods.service';
import { buildCalendarGrid } from '../../services/attendance/vacation-mgmt/calendar.service';
import { evaluateEmployeeDraft, loadDailyLimit, loadEmployeeVacationDays } from '../../services/attendance/vacation-mgmt/context.service';
import { getEmployeeVacationFile } from '../../services/attendance/vacation-mgmt/employee-file.service';
import { countMyUnreadNotices, listMyNotices, markMyNoticesRead } from '../../services/attendance/vacation-mgmt/notices.service';
import { renderCertificatePdf } from '../../services/attendance/vacation-mgmt/pdf/certificate.pdf';
import { renderRequestPdf } from '../../services/attendance/vacation-mgmt/pdf/request.pdf';
import { cancelOwnRequest, submitRequest } from '../../services/attendance/vacation-mgmt/requests.service';
import { getSemester, listSemesters, loadAllotmentStatus } from '../../services/attendance/vacation-mgmt/semesters.service';
import { certificateQuerySchema } from '../../schemas/attendance/vacation-mgmt.schema';
import { myEmployeeId } from './self-employee';
import { audit, handle, idParam, parseQuery, sendPdf, userIdOf } from './vacation-http';

/**
 * Mis vacaciones: el colaborador consulta su saldo, cupo del semestre, avisos y
 * calendario, y envia su solicitud REH-REG-016 con firma grafica. La identidad
 * sale SIEMPRE de la sesion. Montado en /api/my/vacations.
 */

export const overview = handle('No se pudieron cargar tus vacaciones', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const today = await attendanceToday();
  // Semestres vigentes del año en curso (y los de años siguientes solo si RH ya publico su ventana).
  const relevant = selfVisibleSemesters(await listSemesters(), today);
  const lastYear = Math.max(...relevant.map((semester) => semester.year), Number(today.slice(0, 4)));
  // En paralelo: la BD esta en otro servidor y cada consulta en serie suma su viaje de red.
  const [file, unreadNotices, privacyNotice, privacy, allotments] = await Promise.all([
    getEmployeeVacationFile(employeeId),
    countMyUnreadNotices(employeeId),
    getPendingNotice(employeeId),
    getMyPrivacy(employeeId),
    Promise.all(
      relevant.map(async (semester) => ({
        semester,
        allotment: semester.window_status === 'draft' ? null : (await loadAllotmentStatus(semester.id, employeeId)).get(employeeId) ?? null,
      })),
    ),
  ]);
  res.json({
    today,
    profile: file.profile,
    year_summaries: { current_year: file.current_year, years: file.years.filter((summary) => summary.year <= lastYear) },
    hire_date: file.legal.hire_date,
    privileged: file.privileged,
    semesters: allotments,
    requests: file.requests,
    incidents: file.incidents.filter((incident) => incident.status === 'authorized'),
    unread_notices: unreadNotices,
    // Aviso de privacidad por firmar: si `enforced`, no se puede solicitar hasta firmarlo.
    pending_privacy_notice: privacyNotice,
    privacy,
  });
});

export const notices = handle('No se pudieron cargar tus avisos', async (req, res) => {
  res.json(await listMyNotices(await myEmployeeId(req)));
});

export const readNotices = handle('No se pudieron marcar tus avisos', async (req, res) => {
  res.json({ updated: await markMyNoticesRead(await myEmployeeId(req)) });
});

/** Firma del aviso de privacidad vigente: quita el candado de las solicitudes. */
export const signPrivacyNotice = handle('No se pudo firmar el aviso de privacidad', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const body = req.body as { notice_id: number; signature: string };
  const signaturePng = decodeSignaturePng(body.signature) ?? invalid('Traza tu firma para continuar.');
  const result = await signNotice({ noticeId: body.notice_id, employeeId, userId: userIdOf(req), signaturePng, ip: req.ip ?? null });
  if (result.created) {
    audit(req, 'attendance_privacy_notice_signed', { type: 'attendance_privacy_notice', id: body.notice_id, employeeId }, { version: result.version });
  }
  res.status(result.created ? 201 : 200).json({ ok: true });
});

/** El aviso que firme, para volver a leerlo. */
export const signedPrivacyNotice = handle('No se pudo abrir tu aviso de privacidad', async (req, res) => {
  res.json(await getMySignedNotice(await myEmployeeId(req)));
});

/** Vuelvo a autorizar el uso de mis biometricos tras haber retirado mi consentimiento. */
export const grantBiometricConsent = handle('No se pudo guardar tu autorización', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const signaturePng = decodeSignaturePng((req.body as { signature: string }).signature) ?? invalid('Traza tu firma para continuar.');
  await grantConsent({ employeeId, userId: userIdOf(req), signaturePng, ip: req.ip ?? null });
  audit(req, 'attendance_biometric_consent_granted', { type: 'attendance_employee_profile', id: employeeId, employeeId });
  res.status(201).json({ ok: true });
});

/** Calendario del semestre con los dias bloqueados que me aplican y mis vacaciones. */
export const calendar = handle('No se pudo cargar el calendario', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const semesterId = Number(req.query.semester_id);
  if (!Number.isInteger(semesterId) || semesterId <= 0) invalid('Semestre invalido.');
  const semester = await getSemester(semesterId);
  const file = await getEmployeeVacationFile(employeeId);
  const grid = await buildCalendarGrid(semester.start_date, semester.end_date);
  const mine = await loadEmployeeVacationDays(employeeId, semester.start_date, semester.end_date);
  const limit = await loadDailyLimit(employeeId, semester.start_date, semester.end_date);
  const limitDays = (level: 'full' | 'requested') => [...limit.taken.keys()].filter((date) => dailyLimitLevel(limit, date) === level).sort();
  const workingDays = await getWorkingDaySet(employeeId, semester.start_date, semester.end_date);
  const pending = await pool.query<{ day: string }>(
    `SELECT d.day_date::text AS day FROM attendance.vacation_request_days d JOIN attendance.vacation_requests r ON r.id = d.request_id
      WHERE r.employee_id = $1 AND r.status = 'submitted' AND d.operation = 'add' AND d.decision = 'pending'`,
    [employeeId],
  );
  res.json({
    semester,
    days: grid.map((day) => ({
      ...day,
      marks: day.marks.filter((mark) => markApplies({ ...mark, date: day.date }, file.profile.position_key, file.profile.branch_id)),
    })),
    approved: [...mine.approved],
    collective: [...mine.collective],
    pending: pending.rows.map((row) => row.day),
    // Descansos y festivos segun mi horario: elegirlos no gasta mi cupo.
    rest_days: grid.map((day) => day.date).filter((date) => !workingDays.has(date)),
    // Solo fechas: el colaborador no ve quien las tiene.
    daily_limit: { max: limit.max, action: limit.action, full_days: limitDays('full'), requested_days: limitDays('requested') },
  });
});

export const preview = handle('No se pudo revisar tu solicitud', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const body = req.body as { kind: 'request' | 'privileged_change' | 'force_majeure'; add_days: string[]; remove_days: string[] };
  const result = await evaluateEmployeeDraft({ employeeId, kind: body.kind, addDays: body.add_days, removeDays: body.remove_days, bySelf: true });
  res.json({ ...result.evaluation, allotment: result.allotment, privileged: result.privileged, semester: result.semester });
});

export const submit = handle('No se pudo enviar tu solicitud', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const body = req.body as {
    kind: 'request' | 'privileged_change' | 'force_majeure'; add_days: string[]; remove_days: string[]; reason?: string;
    substitute_employee_id?: number; parent_request_id?: number; signature: string;
  };
  const png = decodeSignaturePng(body.signature);
  if (!png) invalid('Traza tu firma para enviar la solicitud.');
  const result = await submitRequest({
    employeeId,
    kind: body.kind,
    addDays: body.add_days,
    removeDays: body.remove_days,
    reason: body.reason,
    substituteEmployeeId: body.substitute_employee_id,
    parentRequestId: body.parent_request_id,
    signaturePng: png,
    userId: userIdOf(req),
    onBehalf: false,
  });
  audit(req, 'attendance_vacation_request_submitted', { type: 'attendance_vacation_request', id: result.id, employeeId }, { folio: result.folio, kind: body.kind });
  res.status(201).json(result);
});

export const cancel = handle('No se pudo retirar tu solicitud', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const id = idParam(req);
  await cancelOwnRequest(id, employeeId, userIdOf(req));
  audit(req, 'attendance_vacation_request_cancelled', { type: 'attendance_vacation_request', id, employeeId });
  res.json({ ok: true });
});

export const requestPdf = handle('No se pudo generar tu solicitud', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const rendered = await renderRequestPdf(idParam(req));
  if (rendered.request.employee.id !== employeeId) throw new AttendanceError('ATTENDANCE_FORBIDDEN', 'Esta solicitud no es tuya.');
  sendPdf(res, rendered.pdf, `${rendered.folio}.pdf`);
});

export const certificate = handle('No se pudo generar tu constancia', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const query = parseQuery(certificateQuerySchema, req);
  const rendered = await renderCertificatePdf(employeeId, query.year);
  sendPdf(res, rendered.pdf, rendered.fileName);
});

