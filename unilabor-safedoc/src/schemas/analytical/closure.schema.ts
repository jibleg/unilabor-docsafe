import { z } from 'zod';

/** Validaciones del cierre mensual del ANA-REG-053 (etapa 5). */

const monthSchema = z
  .string()
  .trim()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Mes invalido; use AAAA-MM.');

export const closuresQuerySchema = z.object({
  branch_id: z.coerce.number().int().positive(),
  month: monthSchema,
});

export const closurePreviewQuerySchema = closuresQuerySchema.extend({
  area_id: z.coerce.number().int().positive(),
});

export const closureIdSchema = z.object({ id: z.coerce.number().int().positive() });

export const signClosureSchema = z.object({
  branch_id: z.number().int().positive(),
  area_id: z.number().int().positive(),
  month: monthSchema,
  slot: z.enum(['ELABORATED', 'REVIEWED', 'APPROVED']),
  signer_title: z.string().trim().min(2, 'Escriba su cargo.').max(160, 'Maximo 160 caracteres.'),
  // PNG en data URL del trazo; tope ~2 MB.
  signature: z.string().min(100, 'Dibuje su firma.').max(2_800_000, 'La firma es demasiado grande.'),
});

export const reopenClosureSchema = z.object({
  reason: z.string().trim().min(5, 'Explique por que se reabre (minimo 5 caracteres).').max(2000, 'Maximo 2000 caracteres.'),
});
