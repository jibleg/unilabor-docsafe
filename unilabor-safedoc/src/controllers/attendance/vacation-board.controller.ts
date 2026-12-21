import type { Request, Response } from 'express';
import { decodeSignaturePng } from '../../utils/signature-image';
import { normalizePositionKey } from '../../services/attendance/engine/vacation-rules';
import { evaluateEmployeeDraft } from '../../services/attendance/vacation-mgmt/context.service';
import { getDashboardSummary, getSemesterCalendar, listEmployeesForSemester } from '../../services/attendance/vacation-mgmt/dashboard.service';
import { listDayCards } from '../../services/attendance/vacation-mgmt/day-card.service';
import { getEmployeeVacationFile } from '../../services/attendance/vacation-mgmt/employee-file.service';
import { renderCertificatePdf } from '../../services/attendance/vacation-mgmt/pdf/certificate.pdf';
import { renderRequestPdf } from '../../services/attendance/vacation-mgmt/pdf/request.pdf';
import { getRequestDetail, listRequests } from '../../services/attendance/vacation-mgmt/requests-query.service';
import { applyAuthorityAction, submitRequest } from '../../services/attendance/vacation-mgmt/requests.service';
import { resolveRequest } from '../../services/attendance/vacation-mgmt/resolve.service';
import {
  certificateQuerySchema,
  listEmployeesQuerySchema,
  listRequestsQuerySchema,
  semesterQuerySchema,
} from '../../schemas/attendance/vacation-mgmt.schema';
import { audit, handle, idParam, parseQuery, sendPdf, userIdOf } from './vacation-http';

/** Tablero de vacaciones de RH: panorama, colaboradores, calendario, bandeja y acciones. */

/** Tarjeta de dias: vacaciones del año por colaborador, una casilla por dia del cupo. */
export const dayCards = handle('No se pudo cargar la tarjeta de dias', async (req, res) => {
  const query = parseQuery(listEmployeesQuerySchema, req);
  res.json(
    await listDayCards({
      semesterId: query.semester_id,
      branchId: query.branch_id,
      search: query.search,
      onlyMissingData: query.only_missing_data,
      page: query.page,
      limit: query.limit,
    }),
  );
});

export const summary = handle('No se pudo cargar el tablero de vacaciones', async (req, res) => {
  const query = parseQuery(semesterQuerySchema, req);
  res.json(await getDashboardSummary(query.semester_id, query.branch_id ?? null));
});

export const employees = handle('No se pudieron cargar los colaboradores', async (req, res) => {
  const query = parseQuery(listEmployeesQuerySchema, req);
  res.json(
    await listEmployeesForSemester({
      semesterId: query.semester_id,
      branchId: query.branch_id,
      search: query.search,
      onlyMissingData: query.only_missing_data,
      onlyWithoutRequest: query.only_without_request,
      page: query.page,
      limit: query.limit,
    }),
  );
});

export const employeeFile = handle('No se pudo cargar la ficha de vacaciones', async (req, res) => {
  res.json(await getEmployeeVacationFile(idParam(req, 'employeeId')));
});

export const calendar = handle('No se pudo cargar el calendario', async (req, res) => {
  const query = parseQuery(semesterQuerySchema, req);
  res.json(await getSemesterCalendar(query.semester_id, query.branch_id ?? null, normalizePositionKey(query.position_key)));
});

export const requests = handle('No se pudieron cargar las solicitudes', async (req, res) => {
  const query = parseQuery(listRequestsQuerySchema, req);
  res.json(await listRequests(query));
});

export const requestDetail = handle('No se pudo abrir la solicitud', async (req, res) => {
  res.json(await getRequestDetail(idParam(req)));
});

export const requestPdf = handle('No se pudo generar el REH-REG-016', async (req, res) => {
  const rendered = await renderRequestPdf(idParam(req));
  sendPdf(res, rendered.pdf, `${rendered.folio}.pdf`);
});

export const resolve = handle('No se pudo resolver la solicitud', async (req, res) => {
  const id = idParam(req);
  const body = req.body as { decisions: Array<{ date: string; operation: 'add' | 'remove'; approve: boolean }>; notes?: string; advance: boolean };
  const result = await resolveRequest({ requestId: id, decisions: body.decisions, notes: body.notes ?? null, advance: body.advance, userId: userIdOf(req) });
  const detail = await getRequestDetail(id);
  // 'submitted' = quedan dias pendientes: se audita como resolucion en curso, no como envio.
  const action = result.status === 'submitted' ? 'attendance_vacation_request_days_resolved' : `attendance_vacation_request_${result.status}`;
  audit(req, action, { type: 'attendance_vacation_request', id, employeeId: detail.employee.id }, {
    folio: detail.folio,
    decisions: body.decisions,
    approved_days: result.approved_days,
    pending_days: result.pending_days,
    advance: body.advance,
    notes: body.notes ?? null,
  });
  res.json({ ...result, request: detail });
});

/** Vista previa de un tramite para un colaborador (RH): errores y avisos sin guardar. */
export const preview = handle('No se pudo evaluar la solicitud', async (req, res) => {
  const body = req.body as { employee_id: number; kind: 'request'; add_days: string[]; remove_days: string[] };
  const result = await evaluateEmployeeDraft({ employeeId: body.employee_id, kind: body.kind, addDays: body.add_days, removeDays: body.remove_days });
  res.json({ ...result.evaluation, allotment: result.allotment, privileged: result.privileged, semester: result.semester, same_role: result.same_role });
});

/** RH captura la solicitud que el colaborador entrego en papel. */
export const submitOnBehalf = handle('No se pudo registrar la solicitud', async (req, res) => {
  const body = req.body as {
    employee_id: number; kind: 'request' | 'privileged_change' | 'force_majeure'; add_days: string[]; remove_days: string[];
    reason?: string; substitute_employee_id?: number; parent_request_id?: number; signature?: string;
  };
  const result = await submitRequest({
    employeeId: body.employee_id,
    kind: body.kind,
    addDays: body.add_days,
    removeDays: body.remove_days,
    reason: body.reason,
    substituteEmployeeId: body.substitute_employee_id,
    parentRequestId: body.parent_request_id,
    signaturePng: body.signature ? decodeSignaturePng(body.signature) : null,
    userId: userIdOf(req),
    onBehalf: true,
  });
  audit(req, 'attendance_vacation_request_captured_on_behalf', { type: 'attendance_vacation_request', id: result.id, employeeId: body.employee_id }, {
    folio: result.folio,
    kind: body.kind,
  });
  res.status(201).json(result);
});

/** Movimiento por autoridad o asignacion directa: se aplica al momento. */
export const authority = handle('No se pudo aplicar la accion', async (req, res) => {
  const body = req.body as { employee_id: number; kind: 'authority_move' | 'direct_assignment'; add_days: string[]; remove_days: string[]; reason: string };
  const result = await applyAuthorityAction({
    employeeId: body.employee_id,
    kind: body.kind,
    addDays: body.add_days,
    removeDays: body.remove_days,
    reason: body.reason,
    userId: userIdOf(req),
  });
  audit(req, `attendance_vacation_${body.kind}`, { type: 'attendance_vacation_request', id: result.id, employeeId: body.employee_id }, {
    folio: result.folio,
    add_days: body.add_days,
    remove_days: body.remove_days,
    reason: body.reason,
    warnings: result.warnings,
  });
  res.status(201).json(result);
});

export const certificate = handle('No se pudo generar la constancia', async (req: Request, res: Response) => {
  const employeeId = idParam(req, 'employeeId');
  const query = parseQuery(certificateQuerySchema, req);
  const rendered = await renderCertificatePdf(employeeId, query.year);
  audit(req, 'attendance_vacation_certificate_issued', { type: 'attendance_vacation', employeeId }, { year: query.year });
  sendPdf(res, rendered.pdf, rendered.fileName);
});
