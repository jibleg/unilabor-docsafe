import type { Request, Response } from 'express';
import type { ZodType, z } from 'zod';
import type { AuthRequest } from '../../middlewares/auth.middleware';
import { registerAuditEvent } from '../../services/audit.service';
import { AttendanceError, invalid } from '../../services/attendance/attendance-errors';
import { handleAttendanceError, parsePositiveInt } from './attendance-http';

/** Utilidades HTTP compartidas por los controladores de gestion de vacaciones. */

export const userIdOf = (req: Request): string => {
  const id = (req as AuthRequest).user?.id;
  if (!id) throw new AttendanceError('ATTENDANCE_UNAUTHENTICATED', 'Sesion invalida o expirada');
  return id;
};

export const idParam = (req: Request, name = 'id'): number => parsePositiveInt(req.params[name]) ?? invalid('Identificador invalido.');

/** Valida req.query con Zod; lanza un AttendanceError 400 con el detalle. */
export const parseQuery = <T extends ZodType>(schema: T, req: Request): z.infer<T> => {
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) {
    invalid(
      'Datos de entrada invalidos',
      parsed.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
    );
  }
  return (parsed as { data: z.infer<T> }).data;
};

export const audit = (
  req: Request,
  action: string,
  entity: { type: string; id?: number | null; employeeId?: number | null },
  metadata: Record<string, unknown> = {},
): void => {
  void registerAuditEvent({
    user_id: userIdOf(req),
    action,
    ip_address: req.ip ?? null,
    module_code: 'ATTENDANCE',
    entity_type: entity.type,
    entity_id: entity.id ?? null,
    employee_id: entity.employeeId ?? null,
    metadata,
  }).catch((error) => console.error('[vacaciones] auditoria:', error));
};

/** Envuelve un handler: errores de dominio con su estado HTTP, el resto 500. */
export const handle =
  (fallback: string, fn: (req: Request, res: Response) => Promise<unknown>) =>
  async (req: Request, res: Response) => {
    try {
      await fn(req, res);
    } catch (error) {
      handleAttendanceError(res, error, fallback);
    }
  };

export const sendPdf = (res: Response, pdf: Buffer, fileName: string, inline = true): void => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${fileName.replace(/"/g, '')}"`);
  res.send(pdf);
};
