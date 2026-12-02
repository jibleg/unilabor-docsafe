import type { Response } from 'express';
import type { AuthRequest } from '../types';
import { readingBoardQuerySchema, readingBoardUserParamsSchema } from '../schemas/quality-reading.schema';
import { getReadingBoard, listCollaboratorReadings } from '../services/quality-reading-board.service';

// Tablero de la Sala de Lectura: solo consulta. Query y parámetros se validan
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
