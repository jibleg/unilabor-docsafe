import type { Response } from 'express';
import type { AuthRequest } from '../types';
import { readingBoardQuerySchema, readingBoardUserParamsSchema } from '../schemas/quality-reading.schema';
import { registerAuditEvent } from '../services/audit.service';
import { getReadingBoard, listCollaboratorReadings } from '../services/quality-reading-board.service';
import { extendCollaboratorReadings, extendExpiredInPublications } from '../services/quality-reading-extend.service';

// Tablero de la Sala de Lectura: consulta y ampliación por colaborador. Query y parámetros se validan
// con Zod aquí porque el middleware `validate` cubre únicamente el body.

const invalid = (res: Response, issues: Array<{ path: PropertyKey[]; message: string }>) =>
  res.status(400).json({
    message: 'Datos de entrada invalidos',
    errors: issues.map((issue) => ({ field: issue.path.map(String).join('.') || '(query)', message: issue.message })),
  });

export const getReadingBoardController = async (req: AuthRequest, res: Response) => {
  const query = readingBoardQuerySchema.safeParse(req.query ?? {});
  if (!query.success) {
    return invalid(res, query.error.issues);
  }

  try {
    return res.json(await getReadingBoard(query.data.origin));
  } catch (error) {
    console.error('Error consultando el tablero de lectura:', error);
    return res.status(500).json({ message: 'No se pudo consultar el tablero de lectura.' });
  }
};

export const listCollaboratorReadingsController = async (req: AuthRequest, res: Response) => {
  const params = readingBoardUserParamsSchema.safeParse(req.params ?? {});
  if (!params.success) {
    return invalid(res, params.error.issues);
  }
  const query = readingBoardQuerySchema.safeParse(req.query ?? {});
  if (!query.success) {
    return invalid(res, query.error.issues);
  }

  try {
    return res.json({ readings: await listCollaboratorReadings(params.data.userId, query.data.origin) });
  } catch (error) {
    console.error('Error consultando las lecturas del colaborador:', error);
    return res.status(500).json({ message: 'No se pudieron consultar las lecturas del colaborador.' });
  }
};

const EXTEND_ERROR_STATUS: Record<string, number> = {
  QUALITY_READING_NOT_FOUND: 404,
  QUALITY_READING_NOT_AVAILABLE: 503,
};

/**
 * «Ampliar plazo» de varias lecturas de UN colaborador en distintos documentos:
 * vencidas, sin firmar o una selección. Las no elegibles se omiten con motivo.
 */
export const extendCollaboratorReadingsController = async (req: AuthRequest, res: Response) => {
  const params = readingBoardUserParamsSchema.safeParse(req.params ?? {});
  if (!params.success) {
    return invalid(res, params.error.issues);
  }
  const user = req.user;
  if (!user?.id) {
    return res.status(401).json({ message: 'Sesion invalida o expirada.' });
  }

  try {
    const result = await extendCollaboratorReadings({
      userId: params.data.userId,
      scope: req.body.scope,
      readingIds: req.body.reading_ids,
      hours: req.body.hours,
    });
    await registerAuditEvent({
      user_id: user.id,
      action: 'QUALITY_READING_EXTEND_COLLABORATOR',
      module_code: 'QUALITY',
      ip_address: req.ip ?? null,
      entity_type: 'quality_reading_collaborator',
      entity_id: null,
      metadata: {
        reader_user_id: params.data.userId,
        scope: req.body.scope,
        hours: req.body.hours,
        note: req.body.note ?? null,
        new_deadline_at: result.new_deadline_at,
        extended: result.extended.map((item) => ({
          reading_id: item.reading_id,
          publication_id: item.publication_id,
          previous_status: item.previous_status,
          status: item.status,
          previous_deadline_at: item.previous_deadline_at,
        })),
        skipped: result.skipped.map((item) => ({ reading_id: item.reading_id, reason_code: item.reason_code })),
      },
    });
    return res.json({
      new_deadline_at: result.new_deadline_at,
      extended: result.extended.map((item) => ({
        reading_id: item.reading_id,
        user_name: item.user_name,
        publication_title: item.publication_title,
        status: item.status,
        new_deadline_at: item.new_deadline_at,
      })),
      skipped: result.skipped.map((item) => ({
        reading_id: item.reading_id,
        user_name: item.user_name,
        publication_title: item.publication_title,
        reason_code: item.reason_code,
        reason: item.reason,
      })),
    });
  } catch (error: any) {
    const status = EXTEND_ERROR_STATUS[error?.code];
    if (status) {
      return res.status(status).json({ message: error.publicMessage ?? 'No se pudo ampliar el plazo.', code: error.code });
    }
    console.error('Error ampliando lecturas del colaborador:', error);
    return res.status(500).json({ message: 'No se pudo ampliar el plazo de las lecturas.' });
  }
};

/** Amplía las lecturas vencidas de varios documentos (seleccionados o todos los que muestra el filtro). */
export const extendExpiredDocumentsController = async (req: AuthRequest, res: Response) => {
  const user = req.user;
  if (!user?.id) {
    return res.status(401).json({ message: 'Sesion invalida o expirada.' });
  }

  try {
    const result = await extendExpiredInPublications({ publicationIds: req.body.publication_ids, hours: req.body.hours });
    await registerAuditEvent({
      user_id: user.id,
      action: 'QUALITY_READING_EXTEND_DOCUMENTS',
      module_code: 'QUALITY',
      ip_address: req.ip ?? null,
      entity_type: 'quality_reading_publication',
      entity_id: null,
      metadata: {
        publication_ids: req.body.publication_ids,
        hours: req.body.hours,
        note: req.body.note ?? null,
        new_deadline_at: result.new_deadline_at,
        extended: result.extended.map((item) => ({
          reading_id: item.reading_id,
          publication_id: item.publication_id,
          reader_user_id: item.user_id,
          previous_status: item.previous_status,
          status: item.status,
          previous_deadline_at: item.previous_deadline_at,
        })),
        skipped: result.skipped.map((item) => ({ reading_id: item.reading_id, reason_code: item.reason_code })),
      },
    });
    return res.json({
      new_deadline_at: result.new_deadline_at,
      documents: result.documents,
      extended: result.extended.map((item) => ({
        reading_id: item.reading_id,
        user_name: item.user_name,
        publication_title: item.publication_title,
        status: item.status,
        new_deadline_at: item.new_deadline_at,
      })),
      skipped: result.skipped.map((item) => ({
        reading_id: item.reading_id,
        user_name: item.user_name,
        publication_title: item.publication_title,
        reason_code: item.reason_code,
        reason: item.reason,
      })),
    });
  } catch (error: any) {
    const status = EXTEND_ERROR_STATUS[error?.code];
    if (status) {
      return res.status(status).json({ message: error.publicMessage ?? 'No se pudo ampliar el plazo.', code: error.code });
    }
    console.error('Error ampliando vencidas de varios documentos:', error);
    return res.status(500).json({ message: 'No se pudo ampliar el plazo de las lecturas.' });
  }
};
