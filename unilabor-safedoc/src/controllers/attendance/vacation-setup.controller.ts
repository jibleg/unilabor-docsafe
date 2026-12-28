import { attendanceToday } from '../../services/attendance/vacation-periods.service';
import {
  buildAccountingWorkbook,
  generateAccountingReport,
  listAccountingReports,
  nextFortnight,
  sendAccountingReport,
} from '../../services/attendance/vacation-mgmt/accounting.service';
import {
  buildCalendarGrid,
  createCalendarDays,
  deactivateCalendarDay,
  deactivateCalendarDays,
  listCalendarMarks,
  setCollectiveDeduction,
  listPositionKeys,
} from '../../services/attendance/vacation-mgmt/calendar.service';
import { applyCollectiveDays } from '../../services/attendance/vacation-mgmt/collective.service';
import {
  grantPrivilege,
  listPositionQuotas,
  listPrivileges,
  revokePrivilege,
  setPrimaryPosition,
  upsertPositionQuota,
} from '../../services/attendance/vacation-mgmt/config.service';
import { cancelDocument, createDocument, listDocuments } from '../../services/attendance/vacation-mgmt/documents.service';
import { cancelTransfer, createTransfer } from '../../services/attendance/vacation-mgmt/transfers.service';
import { renderVacationDocumentPdf, renderVacationPreviewPdf } from '../../services/attendance/vacation-mgmt/pdf/calendar.pdf';
import {
  adjustAllotment,
  closeWindow,
  calculateYearVacations,
  createSemester,
  getSemester,
  listSemesters,
  listUnscheduled,
  openWindow,
  remindWithoutRequest,
  updateSemesterWindow,
} from '../../services/attendance/vacation-mgmt/semesters.service';
import { calendarRangeQuerySchema, documentPreviewQuerySchema } from '../../schemas/attendance/vacation-mgmt.schema';
import { audit, handle, idParam, parseQuery, sendPdf, userIdOf } from './vacation-http';

/** Configuracion y documentos de la gestion de vacaciones (solo RH con control total). */

// --- Semestres y ventanas ------------------------------------------------------

export const semesters = handle('No se pudieron cargar los semestres', async (_req, res) => {
  res.json(await listSemesters());
});

export const createSemesterHandler = handle('No se pudo crear el semestre', async (req, res) => {
  const body = req.body as { year: number; half: 1 | 2 };
  const semester = await createSemester(body.year, body.half);
  audit(req, 'attendance_vacation_semester_created', { type: 'attendance_vacation_semester', id: semester.id }, body);
  res.status(201).json(semester);
});

export const updateWindow = handle('No se pudo guardar la ventana', async (req, res) => {
  const id = idParam(req);
  const before = await getSemester(id);
  const semester = await updateSemesterWindow(id, req.body as never);
  audit(req, 'attendance_vacation_window_updated', { type: 'attendance_vacation_semester', id }, { before, after: req.body });
  res.json(semester);
});

export const openWindowHandler = handle('No se pudo abrir la ventana', async (req, res) => {
  const id = idParam(req);
  const result = await openWindow(id, userIdOf(req));
  audit(req, 'attendance_vacation_window_opened', { type: 'attendance_vacation_semester', id }, { notified: result.notified });
  res.json(result);
});

export const closeWindowHandler = handle('No se pudo cerrar la ventana', async (req, res) => {
  const id = idParam(req);
  const semester = await closeWindow(id, userIdOf(req));
  audit(req, 'attendance_vacation_window_closed', { type: 'attendance_vacation_semester', id });
  res.json(semester);
});

/** Con derecho y dias del cupo sin programar: RH les asigna las fechas al cerrar la ventana. */
export const unscheduled = handle('No se pudo cargar quien tiene dias sin programar', async (req, res) => {
  res.json(await listUnscheduled(idParam(req)));
});

export const remind = handle('No se pudo enviar el recordatorio', async (req, res) => {
  const id = idParam(req);
  const notified = await remindWithoutRequest(id);
  audit(req, 'attendance_vacation_window_reminder', { type: 'attendance_vacation_semester', id }, { notified });
  res.json({ notified });
});

export const calculateYearHandler = handle('No se pudieron calcular las vacaciones', async (req, res) => {
  const { year } = req.body as { year: number };
  const result = await calculateYearVacations(year);
  audit(
    req,
    'attendance_vacation_year_calculated',
    { type: 'attendance_vacation_semester', id: result.semesters[0]?.id ?? null },
    { ...result },
  );
  res.json(result);
});

export const adjustAllotmentHandler = handle('No se pudo ajustar el cupo', async (req, res) => {
  const id = idParam(req);
  const body = req.body as { adjustment: number; reason: string };
  const result = await adjustAllotment(id, body.adjustment, body.reason);
  audit(req, 'attendance_vacation_allotment_adjusted', { type: 'attendance_vacation_allotment', id, employeeId: result.employee_id }, {
    previous: result.previous,
    adjustment: body.adjustment,
    reason: body.reason,
  });
  res.json({ ok: true });
});

export const createTransferHandler = handle('No se pudieron mover los dias', async (req, res) => {
  const body = req.body as { employee_id: number; from_semester_id: number; to_semester_id: number; days: number; reason: string };
  const transfer = await createTransfer({
    employeeId: body.employee_id,
    fromSemesterId: body.from_semester_id,
    toSemesterId: body.to_semester_id,
    days: body.days,
    reason: body.reason,
    userId: userIdOf(req),
  });
  audit(req, 'attendance_vacation_allotment_transferred', { type: 'attendance_vacation_allotment_transfer', id: transfer.id, employeeId: transfer.employee_id }, {
    year: transfer.year,
    from_semester_id: transfer.from_semester_id,
    to_semester_id: transfer.to_semester_id,
    days: transfer.days,
    reason: transfer.reason,
  });
  res.status(201).json(transfer);
});

export const cancelTransferHandler = handle('No se pudo cancelar el movimiento', async (req, res) => {
  const id = idParam(req);
  const body = req.body as { reason: string };
  const transfer = await cancelTransfer(id, body.reason, userIdOf(req));
  audit(req, 'attendance_vacation_allotment_transfer_cancelled', { type: 'attendance_vacation_allotment_transfer', id, employeeId: transfer.employee_id }, {
    days: transfer.days,
    reason: body.reason,
  });
  res.json(transfer);
});

export const applyCollective = handle('No se pudieron aplicar los dias colectivos', async (req, res) => {
  const id = idParam(req);
  const summary = await applyCollectiveDays(id, userIdOf(req));
  audit(req, 'attendance_vacation_collective_applied', { type: 'attendance_vacation_semester', id }, { ...summary });
  res.json(summary);
});

// --- Catalogo de dias (REH-REG-014) ---------------------------------------------

export const calendarDays = handle('No se pudo cargar el catalogo', async (req, res) => {
  const query = parseQuery(calendarRangeQuerySchema, req);
  res.json({ marks: await listCalendarMarks(query.from, query.to), grid: await buildCalendarGrid(query.from, query.to) });
});

export const createCalendarDaysHandler = handle('No se pudo guardar el dia', async (req, res) => {
  const created = await createCalendarDays(req.body as never, userIdOf(req));
  audit(req, 'attendance_vacation_calendar_days_created', { type: 'attendance_vacation_calendar_day' }, { body: req.body, created: created.length });
  res.status(201).json(created);
});

export const deactivateCalendarDayHandler = handle('No se pudo retirar el dia', async (req, res) => {
  const id = idParam(req);
  const row = await deactivateCalendarDay(id, userIdOf(req));
  audit(req, 'attendance_vacation_calendar_day_retired', { type: 'attendance_vacation_calendar_day', id }, { date: row.date, kind: row.kind });
  res.json(row);
});

export const deactivateCalendarDaysHandler = handle('No se pudieron retirar los dias', async (req, res) => {
  const { ids } = req.body as { ids: number[] };
  const rows = await deactivateCalendarDays(ids, userIdOf(req));
  audit(
    req,
    'attendance_vacation_calendar_days_retired',
    { type: 'attendance_vacation_calendar_day' },
    { ids: rows.map((row) => row.id), dates: rows.map((row) => row.date), kinds: [...new Set(rows.map((row) => row.kind))] },
  );
  res.json(rows);
});

export const setCollectiveDeductionHandler = handle('No se pudo cambiar si los dias descuentan', async (req, res) => {
  const { ids, deducts_vacation: deducts } = req.body as { ids: number[]; deducts_vacation: boolean };
  const rows = await setCollectiveDeduction(ids, deducts, userIdOf(req));
  audit(
    req,
    'attendance_vacation_collective_deduction_changed',
    { type: 'attendance_vacation_calendar_day' },
    { ids: rows.map((row) => row.id), dates: rows.map((row) => row.date), deducts_vacation: deducts },
  );
  res.json(rows);
});

export const positionKeys = handle('No se pudieron cargar los puestos', async (_req, res) => {
  res.json(await listPositionKeys());
});

// --- Privilegios y cupos por puesto ---------------------------------------------

export const privileges = handle('No se pudieron cargar los privilegios', async (_req, res) => {
  res.json(await listPrivileges());
});

export const grantPrivilegeHandler = handle('No se pudo otorgar el privilegio', async (req, res) => {
  const body = req.body as { employee_id: number; reason: string; valid_until?: string };
  const id = await grantPrivilege(body.employee_id, body.reason, body.valid_until ?? null, userIdOf(req));
  audit(req, 'attendance_vacation_privilege_granted', { type: 'attendance_vacation_privilege', id, employeeId: body.employee_id }, body);
  res.status(201).json({ id });
});

export const revokePrivilegeHandler = handle('No se pudo retirar el privilegio', async (req, res) => {
  const id = idParam(req);
  const body = req.body as { reason: string };
  const result = await revokePrivilege(id, body.reason, userIdOf(req));
  audit(req, 'attendance_vacation_privilege_revoked', { type: 'attendance_vacation_privilege', id, employeeId: result.employee_id }, body);
  res.json({ ok: true });
});

export const positionQuotas = handle('No se pudieron cargar los cupos', async (_req, res) => {
  res.json(await listPositionQuotas());
});

export const upsertPositionQuotaHandler = handle('No se pudo guardar el cupo', async (req, res) => {
  const body = req.body as { position_key: string; max_simultaneous: number };
  await upsertPositionQuota(body.position_key, body.max_simultaneous, userIdOf(req));
  audit(req, 'attendance_vacation_position_quota_saved', { type: 'attendance_vacation_position_quota' }, body);
  res.json({ ok: true });
});

export const setPrimaryPositionHandler = handle('No se pudo guardar el puesto principal', async (req, res) => {
  const id = idParam(req);
  const { position_id: positionId } = req.body as { position_id: number | null };
  const { previous } = await setPrimaryPosition(id, positionId);
  audit(req, 'attendance_vacation_primary_position_set', { type: 'employee', id }, { previous, position_id: positionId });
  res.json({ ok: true });
});

// --- REH-REG-014 y adendas ------------------------------------------------------

export const documents = handle('No se pudieron cargar los documentos', async (req, res) => {
  res.json(await listDocuments(idParam(req)));
});

export const createDocumentHandler = handle('No se pudo generar el documento', async (req, res) => {
  const semesterId = idParam(req);
  const body = req.body as { doc_type: 'calendar' | 'addendum'; director_employee_id: number };
  const doc = await createDocument(semesterId, body.doc_type, body.director_employee_id, userIdOf(req));
  audit(req, 'attendance_vacation_document_sent_to_signature', { type: 'attendance_vacation_document', id: doc.id }, {
    folio: doc.folio,
    doc_type: doc.doc_type,
    director_employee_id: body.director_employee_id,
  });
  res.status(201).json(doc);
});

export const cancelDocumentHandler = handle('No se pudo cancelar el documento', async (req, res) => {
  const id = idParam(req);
  const doc = await cancelDocument(id, (req.body as { reason: string }).reason, userIdOf(req));
  audit(req, 'attendance_vacation_document_cancelled', { type: 'attendance_vacation_document', id }, { folio: doc.folio, reason: doc.cancel_reason });
  res.json(doc);
});

/** Vista previa del REH-REG-014 (o de la siguiente adenda): solo lectura, no llega al Buzon de firmas. */
export const documentPreviewPdf = handle('No se pudo generar la vista previa', async (req, res) => {
  const { days, branch_id: branchId, director_employee_id: directorId } = parseQuery(documentPreviewQuerySchema, req);
  const rendered = await renderVacationPreviewPdf(idParam(req), { days, branchId: branchId ?? null, directorId: directorId ?? null }, userIdOf(req));
  sendPdf(res, rendered.pdf, rendered.fileName);
});

export const documentPdf = handle('No se pudo generar el PDF', async (req, res) => {
  const rendered = await renderVacationDocumentPdf(idParam(req));
  sendPdf(res, rendered.pdf, `${rendered.folio}.pdf`);
});

// --- Contabilidad ---------------------------------------------------------------

export const accountingReports = handle('No se pudieron cargar las relaciones', async (_req, res) => {
  res.json({ reports: await listAccountingReports(), suggested: nextFortnight(await attendanceToday()) });
});

export const generateAccounting = handle('No se pudo generar la relacion', async (req, res) => {
  const body = req.body as { period_from: string; period_to: string };
  const id = await generateAccountingReport(body.period_from, body.period_to, userIdOf(req));
  audit(req, 'attendance_vacation_accounting_generated', { type: 'attendance_vacation_accounting', id }, body);
  res.status(201).json({ id });
});

export const accountingExcel = handle('No se pudo generar el Excel', async (req, res) => {
  const { buffer, fileName } = await buildAccountingWorkbook(idParam(req));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.send(buffer);
});

export const sendAccounting = handle('No se pudo enviar el correo', async (req, res) => {
  const id = idParam(req);
  const body = req.body as { email: string; message: string };
  await sendAccountingReport(id, body.email, body.message, userIdOf(req));
  audit(req, 'attendance_vacation_accounting_sent', { type: 'attendance_vacation_accounting', id }, body);
  res.json({ ok: true });
});
