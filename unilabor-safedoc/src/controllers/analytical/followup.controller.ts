import fs from 'fs/promises';
import type { Response } from 'express';
import {
  attachmentFieldsSchema,
  closeFollowupSchema,
  createActionSchema,
  followupChildParamsSchema,
  followupIdSchema,
  listFollowupsQuerySchema,
  returnFollowupSchema,
  trendSettingsSchema,
  updateActionSchema,
  updateFollowupSchema,
  voidAttachmentSchema,
} from '../../schemas/analytical/followup.schema';
import { auditAnalytical } from '../../services/analytical/analytical-shared';
import { invalid } from '../../services/analytical/analytical-errors';
import {
  addAction,
  addAttachment,
  resolveAttachmentFile,
  updateAction,
  voidAttachment,
} from '../../services/analytical/followup-evidence.service';
import {
  closeFollowup,
  getFollowup,
  listFollowups,
  returnFollowup,
  submitFollowup,
  updateFollowup,
} from '../../services/analytical/followup.service';
import { getTrendSettings, updateTrendSettings } from '../../services/analytical/trend-settings.service';
import type { AuthRequest } from '../../types';
import { handle, handleAnalyticalError, parseInput } from './analytical-http';

const idOf = (req: AuthRequest) => parseInput(followupIdSchema, req.params).id;

export const listFollowupsController = handle(
  async (req) => ({ followups: await listFollowups(parseInput(listFollowupsQuerySchema, req.query)) }),
  'No se pudo obtener el seguimiento.',
);

export const getFollowupController = handle(
  async (req) => ({ followup: await getFollowup(idOf(req), req.user!.id) }),
  'No se pudo obtener el seguimiento.',
);

export const updateFollowupController = handle(
  async (req) => ({
    followup: await updateFollowup(idOf(req), parseInput(updateFollowupSchema, req.body), req.user!.id),
  }),
  'No se pudo guardar el seguimiento.',
);

export const submitFollowupController = handle(
  async (req) => ({ followup: await submitFollowup(idOf(req), req.user!.id) }),
  'No se pudo enviar a revisión.',
);

export const returnFollowupController = handle(async (req) => {
  const { note } = parseInput(returnFollowupSchema, req.body);
  return { followup: await returnFollowup(idOf(req), note, req.user!.id) };
}, 'No se pudo devolver el seguimiento.');

export const closeFollowupController = handle(
  async (req) => ({
    followup: await closeFollowup(idOf(req), parseInput(closeFollowupSchema, req.body), req.user!.id),
  }),
  'No se pudo cerrar el seguimiento.',
);

export const addActionController = handle(
  async (req) => ({ followup: await addAction(idOf(req), parseInput(createActionSchema, req.body), req.user!.id) }),
  'No se pudo registrar la acción.',
  201,
);

export const updateActionController = handle(async (req) => {
  const { id, childId } = parseInput(followupChildParamsSchema, req.params);
  return { followup: await updateAction(id, childId, parseInput(updateActionSchema, req.body), req.user!.id) };
}, 'No se pudo actualizar la acción.');

export const voidAttachmentController = handle(async (req) => {
  const { id, childId } = parseInput(followupChildParamsSchema, req.params);
  const { reason } = parseInput(voidAttachmentSchema, req.body);
  return { followup: await voidAttachment(id, childId, reason, req.user!.id) };
}, 'No se pudo anular el adjunto.');

/** Multipart: `file` + category + title. Si algo falla, el archivo recien subido se descarta. */
export const addAttachmentController = async (req: AuthRequest, res: Response) => {
  try {
    const id = idOf(req);
    if (!req.file) invalid('Adjunte un archivo PDF o una imagen.');
    const fields = parseInput(attachmentFieldsSchema, req.body);
    return res.status(201).json({ followup: await addAttachment(id, req.file!, fields, req.user!.id) });
  } catch (error) {
    if (req.file?.path) await fs.unlink(req.file.path).catch(() => undefined);
    return handleAnalyticalError(res, error, 'No se pudo cargar el adjunto.');
  }
};

export const viewAttachmentController = async (req: AuthRequest, res: Response) => {
  try {
    const { id, childId } = parseInput(followupChildParamsSchema, req.params);
    const file = await resolveAttachmentFile(id, childId);
    await auditAnalytical(req.user!.id, 'analytical_followup_attachment_viewed', 'analytical_followup', id, {
      attachment_id: childId,
    });
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.originalName)}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(file.absolute);
  } catch (error) {
    return handleAnalyticalError(res, error, 'No se pudo abrir el adjunto.');
  }
};

export const getTrendSettingsController = handle(
  async () => ({ settings: await getTrendSettings() }),
  'No se pudo obtener el criterio de tendencia.',
);

export const updateTrendSettingsController = handle(
  async (req) => ({ settings: await updateTrendSettings(parseInput(trendSettingsSchema, req.body), req.user!.id) }),
  'No se pudo guardar el criterio de tendencia.',
);
