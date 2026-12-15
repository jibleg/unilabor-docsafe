import { z } from 'zod';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener el formato AAAA-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'La fecha no existe');

/** Módulos que tienen su propia pantalla de auditoría. */
export const auditModule = z.enum(['RH'], 'El módulo no es válido');

/** Filtros de la bitácora: días completos (hora de México) y, opcional, quién hizo el movimiento. */
export const auditActivityQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
    /** Quién hizo el movimiento. */
    user_id: z.uuid('El colaborador no es válido').optional(),
    /** A quién se refiere el movimiento. */
    employee_id: z.coerce.number().int().positive('El expediente no es válido').optional(),
    module_code: auditModule.optional(),
    page: z.unknown().optional(),
    limit: z.unknown().optional(),
  })
  .refine((query) => query.from <= query.to, { message: 'La fecha «desde» no puede ser posterior a «hasta»', path: ['from'] });

export type AuditActivityQuery = z.infer<typeof auditActivityQuerySchema>;
