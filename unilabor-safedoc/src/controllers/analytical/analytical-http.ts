import type { Response } from 'express';
import type { ZodType } from 'zod';
import { AnalyticalError, ERROR_HTTP_STATUS, invalid } from '../../services/analytical/analytical-errors';
import type { AuthRequest } from '../../types';

/** Valida params/query con Zod; ante error lanza AnalyticalError 400 con detalle por campo. */
export const parseInput = <T>(schema: ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const first = result.error.issues[0]?.message;
  return invalid(
    first && !first.startsWith('Invalid') ? first : 'Parametros de entrada invalidos',
    result.error.issues.map((issue) => ({ field: issue.path.join('.') || '(entrada)', message: issue.message })),
  );
};

/** Traduce un error a HTTP: los AnalyticalError llevan mensaje publico; el resto es 500. */
export const handleAnalyticalError = (res: Response, error: unknown, fallbackMessage: string): Response => {
  if (error instanceof AnalyticalError) {
    return res.status(ERROR_HTTP_STATUS[error.code]).json({
      message: error.publicMessage,
      ...(error.details !== undefined ? { details: error.details } : {}),
    });
  }
  console.error(`[analytical] ${fallbackMessage}:`, error);
  return res.status(500).json({ message: fallbackMessage });
};

/**
 * Envuelve un handler: ejecuta, responde JSON con `status` y traduce errores.
 * Mantiene los controladores en una linea por endpoint.
 */
export const handle =
  (work: (req: AuthRequest) => Promise<unknown>, fallbackMessage: string, status = 200) =>
  async (req: AuthRequest, res: Response) => {
    try {
      return res.status(status).json(await work(req));
    } catch (error) {
      return handleAnalyticalError(res, error, fallbackMessage);
    }
  };
