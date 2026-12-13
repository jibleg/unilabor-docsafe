import { z } from 'zod';

/** Validaciones del seguimiento de alertas (etapa 4). */

const monthSchema = z
  .string()
  .trim()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Mes invalido; use AAAA-MM.');
const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha invalida; use AAAA-MM-DD.');

/** Texto opcional: no enviado = sin cambio (undefined); vacio o solo espacios = null. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Maximo ${max} caracteres.`)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value || null));
const requiredText = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max, `Maximo ${max} caracteres.`);

export const FOLLOWUP_STATUSES = ['OPEN', 'SUBMITTED', 'CLOSED', 'VOIDED'] as const;
export const FOLLOWUP_KINDS = ['NONCONFORMITY', 'REVIEW'] as const;
export const PATIENT_IMPACTS = ['NONE', 'NOT_SIGNIFICANT', 'SIGNIFICANT'] as const;
export const ACTION_TYPES = ['CORRECTION', 'CORRECTIVE', 'PREVENTIVE'] as const;
export const ATTACHMENT_CATEGORIES = ['ANA_REG_062', 'SGC_REG_006', 'OTHER'] as const;

export const followupIdSchema = z.object({ id: z.coerce.number().int().positive() });
export const followupChildParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  childId: z.coerce.number().int().positive(),
});

export const listFollowupsQuerySchema = z.object({
  branch_id: z.coerce.number().int().positive().optional(),
  status: z.enum(FOLLOWUP_STATUSES).optional(),
  kind: z.enum(FOLLOWUP_KINDS).optional(),
  month_from: monthSchema.optional(),
  month_to: monthSchema.optional(),
});

/** Lo que llena el quimico (todo opcional al guardar; al enviar se exige segun el tipo). */
export const updateFollowupSchema = z.object({
  analyst_comment: optionalText(4000),
  patient_impact: z.enum(PATIENT_IMPACTS).nullable().optional(),
  impact_assessment: optionalText(4000),
  cause: optionalText(4000),
  reg062_folio: optionalText(60),
  reg006_folio: optionalText(60),
});

export const returnFollowupSchema = z.object({
  note: requiredText(2000, 'Indique que falta o que debe corregirse.'),
});

export const closeFollowupSchema = z.object({
  note: requiredText(2000, 'Anote la verificacion del cierre.'),
  effective: z
    .boolean()
    .nullable()
    .optional()
    .transform((value) => value ?? null),
});

export const createActionSchema = z.object({
  action_type: z.enum(ACTION_TYPES),
  description: requiredText(2000, 'Describa la accion.'),
  responsible: requiredText(160, 'Indique el responsable.'),
  due_date: dateSchema,
});

export const updateActionSchema = z
  .object({
    description: requiredText(2000, 'Describa la accion.').optional(),
    responsible: requiredText(160, 'Indique el responsable.').optional(),
    due_date: dateSchema.optional(),
    done_on: dateSchema.nullable().optional(),
    cancel_reason: optionalText(1000),
  })
  .refine((value) => Object.values(value).some((v) => v !== undefined), 'Sin cambios.');

/** Campos de texto del multipart (el archivo lo valida multer). */
export const attachmentFieldsSchema = z.object({
  category: z.enum(ATTACHMENT_CATEGORIES),
  title: requiredText(200, 'Escriba un titulo para el adjunto.'),
});

export const voidAttachmentSchema = z.object({
  reason: requiredText(1000, 'Indique por que se anula el adjunto.'),
});

export const trendSettingsSchema = z.object({
  index_threshold: z.number().min(0.5, 'El umbral va de 0.50 a 1.00.').max(1, 'El umbral va de 0.50 a 1.00.'),
  consecutive_months: z.number().int().min(2, 'De 2 a 12 meses.').max(12, 'De 2 a 12 meses.'),
});

export type ListFollowupsQuery = z.infer<typeof listFollowupsQuerySchema>;
export type UpdateFollowupInput = z.infer<typeof updateFollowupSchema>;
export type CloseFollowupInput = z.infer<typeof closeFollowupSchema>;
export type CreateActionInput = z.infer<typeof createActionSchema>;
export type UpdateActionInput = z.infer<typeof updateActionSchema>;
export type AttachmentFieldsInput = z.infer<typeof attachmentFieldsSchema>;
