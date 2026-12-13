import type { Response } from 'express';
import {
  closureIdSchema,
  closurePreviewQuerySchema,
  closuresQuerySchema,
  reopenClosureSchema,
  signClosureSchema,
} from '../../schemas/analytical/closure.schema';
import { auditAnalytical } from '../../services/analytical/analytical-shared';
import {
  getClosurePdf,
  listClosures,
  previewClosurePdf,
  reopenClosure,
  signClosure,
} from '../../services/analytical/closure.service';
import type { AuthRequest } from '../../types';
import { handle, handleAnalyticalError, parseInput } from './analytical-http';

export const listClosuresController = handle(async (req) => {
  const { branch_id, month } = parseInput(closuresQuerySchema, req.query);
  return { areas: await listClosures(req.user!.id, branch_id, month) };
}, 'No se pudo obtener el cierre del mes.');

export const signClosureController = handle(async (req) => {
  const input = parseInput(signClosureSchema, req.body);
  const meta = { ip: req.ip ?? null, userAgent: req.get('user-agent') ?? null };
  return { areas: await signClosure(req.user!.id, input, meta) };
}, 'No se pudo registrar la firma.');

export const reopenClosureController = handle(async (req) => {
  const { id } = parseInput(closureIdSchema, req.params);
  const { reason } = parseInput(reopenClosureSchema, req.body);
  return { areas: await reopenClosure(req.user!.id, id, reason) };
}, 'No se pudo reabrir el registro.');

const sendPdf = (res: Response, body: Buffer | string, fileName: string) => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(fileName)}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return typeof body === 'string' ? res.sendFile(body) : res.send(body);
};

export const getClosurePdfController = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = parseInput(closureIdSchema, req.params);
    const file = await getClosurePdf(id);
    await auditAnalytical(req.user!.id, 'analytical_closure_pdf_viewed', 'analytical_monthly_closure', id, {});
    return sendPdf(res, file.absolute, file.fileName);
  } catch (error) {
    return handleAnalyticalError(res, error, 'No se pudo abrir el PDF.');
  }
};

export const previewClosurePdfController = async (req: AuthRequest, res: Response) => {
  try {
    const { branch_id, area_id, month } = parseInput(closurePreviewQuerySchema, req.query);
    return sendPdf(res, await previewClosurePdf(branch_id, area_id, month), `ANA-REG-053 vista previa ${month}.pdf`);
  } catch (error) {
    return handleAnalyticalError(res, error, 'No se pudo generar la vista previa.');
  }
};
