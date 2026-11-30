import type { Request } from 'express';
import pool from '../../config/db';
import { decodeSignaturePng } from '../../utils/signature-image';
import { AttendanceError, invalid } from '../../services/attendance/attendance-errors';
import { markApplies } from '../../services/attendance/engine/vacation-rules';
import { resolveEmployeeIdForUser } from '../../services/rh-supervision-signers.service';
import { attendanceToday } from '../../services/attendance/vacation-periods.service';
import { buildCalendarGrid } from '../../services/attendance/vacation-mgmt/calendar.service';
import { evaluateEmployeeDraft, loadEmployeeVacationDays } from '../../services/attendance/vacation-mgmt/context.service';
import { getEmployeeVacationFile } from '../../services/attendance/vacation-mgmt/employee-file.service';
import { countMyUnreadNotices, listMyNotices, markMyNoticesRead } from '../../services/attendance/vacation-mgmt/notices.service';
import { renderCertificatePdf } from '../../services/attendance/vacation-mgmt/pdf/certificate.pdf';
import { renderRequestPdf } from '../../services/attendance/vacation-mgmt/pdf/request.pdf';
import { cancelOwnRequest, submitRequest } from '../../services/attendance/vacation-mgmt/requests.service';
import { getSemester, listSemesters, loadAllotmentStatus } from '../../services/attendance/vacation-mgmt/semesters.service';
import { certificateQuerySchema } from '../../schemas/attendance/vacation-mgmt.schema';
import { audit, handle, idParam, parseQuery, sendPdf, userIdOf } from './vacation-http';

/**
 * Mis vacaciones: el colaborador consulta su saldo, cupo del semestre, avisos y
 * calendario, y envia su solicitud REH-REG-016 con firma grafica. La identidad
 * sale SIEMPRE de la sesion. Montado en /api/my/vacations.
 */

const myEmployeeId = async (req: Request): Promise<number> => {
  const employeeId = await resolveEmployeeIdForUser(userIdOf(req));
  if (!employeeId) throw new AttendanceError('ATTENDANCE_FORBIDDEN', 'Tu usuario no esta vinculado a un expediente de colaborador.');
  return employeeId;
};

export const overview = handle('No se pudieron cargar tus vacaciones', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const today = await attendanceToday();
  // Solo semestres que RH ya creo y que no han terminado; el cupo existe desde que RH abre la ventana.
  const relevant = (await listSemesters())
    .filter((semester) => semester.end_date >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
    .slice(0, 3);
  const file = await getEmployeeVacationFile(employeeId);
  const allotments = [];
  for (const semester of relevant) {
    const allotment = semester.window_status === 'draft' ? null : (await loadAllotmentStatus(semester.id, employeeId)).get(employeeId) ?? null;
    allotments.push({ semester, allotment });
  }
  res.json({
    today,
    profile: file.profile,
    year_summaries: { current_year: file.current_year, years: file.years },
    hire_date: file.legal.hire_date,
    privileged: file.privileged,
    semesters: allotments,
    requests: file.requests,
    incidents: file.incidents.filter((incident) => incident.status === 'authorized'),
    unread_notices: await countMyUnreadNotices(employeeId),
  });
});

export const notices = handle('No se pudieron cargar tus avisos', async (req, res) => {
  res.json(await listMyNotices(await myEmployeeId(req)));
});

export const readNotices = handle('No se pudieron marcar tus avisos', async (req, res) => {
  res.json({ updated: await markMyNoticesRead(await myEmployeeId(req)) });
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
  const pending = await pool.query<{ day: string }>(
    `SELECT d.day_date::text AS day FROM attendance.vacation_request_days d JOIN attendance.vacation_requests r ON r.id = d.request_id
      WHERE r.employee_id = $1 AND r.status = 'submitted' AND d.operation = 'add'`,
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
  });
});

export const preview = handle('No se pudo revisar tu solicitud', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const body = req.body as { kind: 'request' | 'privileged_change' | 'force_majeure'; add_days: string[]; remove_days: string[] };
  const result = await evaluateEmployeeDraft({ employeeId, kind: body.kind, addDays: body.add_days, removeDays: body.remove_days });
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

/** Compañeros activos para elegir suplente (solo nombre). */
export const colleagues = handle('No se pudieron cargar los compañeros', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const { rows } = await pool.query<{ id: string; full_name: string; position: string | null }>(
    `SELECT e.id::text, e.full_name, COALESCE(pp.name, e.position) AS position FROM public.employees e
       LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id
      WHERE e.is_active AND e.id <> $1 AND e.branch_id IS NOT DISTINCT FROM (SELECT branch_id FROM public.employees WHERE id = $1)
      ORDER BY e.full_name`,
    [employeeId],
  );
  res.json(rows.map((row) => ({ id: Number(row.id), full_name: row.full_name, position: row.position })));
});
