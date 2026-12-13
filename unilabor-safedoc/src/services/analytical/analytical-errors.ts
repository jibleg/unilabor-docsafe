/**
 * Errores de dominio del modulo de desempeno analitico. Los controladores los
 * traducen a HTTP con `handleAnalyticalError` (controllers/analytical/analytical-http.ts).
 */
export type AnalyticalErrorCode = 'ANALYTICAL_INVALID' | 'ANALYTICAL_NOT_FOUND' | 'ANALYTICAL_CONFLICT' | 'ANALYTICAL_FORBIDDEN';

export class AnalyticalError extends Error {
  readonly code: AnalyticalErrorCode;
  readonly publicMessage: string;
  readonly details: unknown;

  constructor(code: AnalyticalErrorCode, publicMessage: string, details?: unknown) {
    super(`${code}: ${publicMessage}`);
    this.name = 'AnalyticalError';
    this.code = code;
    this.publicMessage = publicMessage;
    this.details = details;
  }
}

export const invalid = (message: string, details?: unknown): never => {
  throw new AnalyticalError('ANALYTICAL_INVALID', message, details);
};
export const notFound = (message: string): never => {
  throw new AnalyticalError('ANALYTICAL_NOT_FOUND', message);
};
export const conflict = (message: string): never => {
  throw new AnalyticalError('ANALYTICAL_CONFLICT', message);
};
export const forbidden = (message: string): never => {
  throw new AnalyticalError('ANALYTICAL_FORBIDDEN', message);
};

export const ERROR_HTTP_STATUS: Record<AnalyticalErrorCode, number> = {
  ANALYTICAL_INVALID: 400,
  ANALYTICAL_NOT_FOUND: 404,
  ANALYTICAL_CONFLICT: 409,
  ANALYTICAL_FORBIDDEN: 403,
};

export const isUniqueViolation = (error: unknown): boolean => (error as { code?: string })?.code === '23505';
export const isForeignKeyViolation = (error: unknown): boolean => (error as { code?: string })?.code === '23503';
