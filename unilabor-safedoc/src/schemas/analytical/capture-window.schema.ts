import { z } from 'zod';

/** Validaciones del periodo de captura y de las aperturas extraordinarias. */

const idsSchema = z.array(z.number().int().positive()).min(1, 'Elija al menos un analito.').max(200);
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida; use HH:MM (24 horas).');
const daySchema = z.number().int().min(1, 'El día va del 1 al 28.').max(28, 'El día va del 1 al 28.');
const monthSchema = z
  .string()
  .trim()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Mes invalido; use AAAA-MM.');

/**
 * CONTINUOUS = abierta sin interrupcion de la apertura al cierre (noches incluidas);
 * DAILY = cada dia del periodo, solo entre las dos horas.
 */
export const SCHEDULE_MODES = ['CONTINUOUS', 'DAILY'] as const;

export const windowRuleSchema = z
  .object({
    schedule_mode: z.enum(SCHEDULE_MODES, { message: 'Elija el tipo de horario.' }).default('CONTINUOUS'),
    open_day: daySchema,
    open_time: timeSchema,
    close_day: daySchema,
    close_time: timeSchema,
  })
  .refine((rule) => rule.open_day <= rule.close_day, {
    message: 'El día de cierre no puede ser anterior al de apertura.',
    path: ['close_day'],
  })
  .refine((rule) => rule.open_time < rule.close_time || (rule.schedule_mode === 'CONTINUOUS' && rule.open_day < rule.close_day), {
    message: 'La hora de cierre debe ser posterior a la de apertura.',
    path: ['close_time'],
  });

export const captureWindowsQuerySchema = z.object({
  branch_id: z.coerce.number().int().positive(),
  month: monthSchema,
});

/** `window: null` quita el limite. */
export const setCaptureWindowsSchema = z.object({
  branch_analyte_ids: idsSchema,
  window: windowRuleSchema.nullable(),
});

export const openExtensionsSchema = z.object({
  branch_analyte_ids: idsSchema,
  month: monthSchema,
  close_date: z.iso.date('Fecha límite inválida.'),
  close_time: timeSchema,
  reason: z
    .string()
    .trim()
    .min(10, 'Explique el motivo (al menos 10 caracteres).')
    .max(500, 'Motivo muy largo.'),
});

export type WindowRule = z.infer<typeof windowRuleSchema>;
export type SetCaptureWindowsInput = z.infer<typeof setCaptureWindowsSchema>;
export type OpenExtensionsInput = z.infer<typeof openExtensionsSchema>;
