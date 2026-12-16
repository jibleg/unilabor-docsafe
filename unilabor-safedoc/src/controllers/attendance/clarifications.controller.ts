import type { Request, Response } from 'express';
import { collectUploadedFiles } from '../../middlewares/attendance-upload.middleware';
import { dayDateSchema } from '../../schemas/attendance/days.schema';
import {
  createClarificationSchema,
  listClarificationsSchema,
  monthSchema,
  type AcceptClarificationInput,
} from '../../schemas/attendance/clarifications.schema';
import { invalid } from '../../services/attendance/attendance-errors';
import {
  acceptClarification,
  countPendingClarifications,
  createClarification,
  getClarificationDetail,
  getClarificationFile,
  listClarifications,
  rejectClarification,
} from '../../services/attendance/clarifications.service';
import { getMyDay, getMyMonth, renderMyMonthPdf } from '../../services/attendance/my-attendance.service';
import { safeUnlink } from '../../utils/file-storage';
import { myEmployeeId } from './self-employee';
import { audit, handle, idParam, parseQuery, sendPdf, userIdOf } from './vacation-http';

const actorOf = (req: Request) => ({ userId: userIdOf(req), ip: req.ip ?? null });

const sendFile = (res: Response, file: { absolutePath: string; mimeType: string; fileName: string }): void => {
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(file.absolutePath);
};

// ----------------------------------------------------------------------------- Mi asistencia (/api/my/attendance)

export const myMonth = handle('No se pudo cargar tu asistencia', async (req, res) => {
  res.json(await getMyMonth(await myEmployeeId(req), parseQuery(monthSchema, req).month));
});

export const myDay = handle('No se pudo cargar el día', async (req, res) => {
  const date = dayDateSchema.safeParse(req.params.date);
  res.json(await getMyDay(await myEmployeeId(req), date.success ? date.data : invalid('Fecha inválida.')));
});

export const myPdf = handle('No se pudo generar tu registro', async (req, res) => {
  const employeeId = await myEmployeeId(req);
  const { month } = parseQuery(monthSchema, req);
  const pdf = await renderMyMonthPdf(employeeId, month);
  audit(req, 'attendance_self_record_downloaded', { type: 'attendance_labor_record', employeeId }, { month });
  sendPdf(res, pdf, `Mi-asistencia-${month}.pdf`, false);
});

export const requestClarification = handle('No se pudo enviar tu aclaración', async (req, res) => {
  const files = collectUploadedFiles(req);
  try {
    if (files.length > 1) invalid('Adjunta un solo archivo.');
    const body = createClarificationSchema.safeParse(req.body ?? {});
    if (!body.success) return invalid(body.error.issues[0]?.message ?? 'Datos de entrada inválidos.');
    const clarification = await createClarification(await myEmployeeId(req), body.data, files[0], actorOf(req));
    res.status(201).json({ clarification });
  } catch (error) {
    // La solicitud no se guardo: el archivo no llego a ser evidencia.
    files.forEach((file) => safeUnlink(file.path));
    throw error;
  }
});

export const myClarificationFile = handle('No se pudo abrir el archivo', async (req, res) => {
  sendFile(res, await getClarificationFile(idParam(req), await myEmployeeId(req)));
});

// ----------------------------------------------------------------------------- RH (/api/attendance/clarifications)

export const list = handle('No se pudieron consultar las aclaraciones', async (req, res) => {
  res.json(await listClarifications(parseQuery(listClarificationsSchema, req)));
});

export const pendingCount = handle('No se pudieron contar las aclaraciones', async (_req, res) => {
  res.json({ pending: await countPendingClarifications() });
});

export const detail = handle('No se pudo consultar la aclaración', async (req, res) => {
  res.json(await getClarificationDetail(idParam(req)));
});

export const file = handle('No se pudo abrir el archivo', async (req, res) => {
  sendFile(res, await getClarificationFile(idParam(req), null));
});

export const accept = handle('No se pudo aceptar la aclaración', async (req, res) => {
  res.json(await acceptClarification(idParam(req), req.body as AcceptClarificationInput, actorOf(req)));
});

export const reject = handle('No se pudo rechazar la aclaración', async (req, res) => {
  res.json({ clarification: await rejectClarification(idParam(req), (req.body as { response: string }).response, actorOf(req)), warnings: [] });
});
