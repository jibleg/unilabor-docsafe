import { z } from 'zod';
import { dayDateSchema } from './days.schema';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida (usa HH:MM).');
const optionalTime = z.union([time, z.literal('')]).optional().transform((value) => value || undefined);

export const CLARIFICATION_KINDS = ['missing_in', 'missing_out', 'wrong_time', 'absence', 'other'] as const;

/** Llega por multipart (archivo opcional). */
export const createClarificationSchema = z
  .object({
    work_date: dayDateSchema,
    kind: z.enum(CLARIFICATION_KINDS),
    requested_in: optionalTime,
    requested_out: optionalTime,
    comment: z.string().trim().min(5, 'Explica qué ocurrió (mínimo 5 caracteres).').max(1000),
  })
  .refine((body) => body.kind !== 'missing_in' || body.requested_in, { message: 'Indica la hora de entrada.', path: ['requested_in'] })
  .refine((body) => body.kind !== 'missing_out' || body.requested_out, { message: 'Indica la hora de salida.', path: ['requested_out'] })
  .refine((body) => body.kind !== 'wrong_time' || body.requested_in || body.requested_out, { message: 'Indica la hora correcta.', path: ['requested_in'] });
export type CreateClarificationInput = z.infer<typeof createClarificationSchema>;

export const listClarificationsSchema = z.object({
  status: z.enum(['pending', 'accepted', 'rejected']).optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().optional(),
});
export type ListClarificationsQuery = z.infer<typeof listClarificationsSchema>;

export const acceptClarificationSchema = z
  .object({
    response: z.string().trim().max(500).optional(),
    punches: z.array(z.object({ punch_type: z.enum(['in', 'out']), date: dayDateSchema, time })).max(2).default([]),
    incident: z.object({ incident_type_id: z.number().int().positive(), hours: z.number().positive().max(24).optional() }).optional(),
  })
  .refine((body) => (body.punches.length > 0) !== Boolean(body.incident), { message: 'Elige las checadas o la incidencia que corrigen el día.', path: ['punches'] })
  .refine((body) => new Set(body.punches.map((item) => item.punch_type)).size === body.punches.length, { message: 'Solo una entrada y una salida.', path: ['punches'] });
export type AcceptClarificationInput = z.infer<typeof acceptClarificationSchema>;

export const rejectClarificationSchema = z.object({ response: z.string().trim().min(5, 'Escribe el motivo (mínimo 5 caracteres).').max(500) });

export const monthSchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mes inválido (usa AAAA-MM).') });
