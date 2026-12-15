import { z } from 'zod';

/** Validaciones de los indicadores del SGC (SGC-REG-023). */

export const PROCESSES = ['Global', 'Preexamen', 'Examen', 'Postexamen', 'Procesos de apoyo', 'Mejora continua'] as const;

const text = (label: string, max: number) =>
  z.string().trim().min(1, `${label}: es obligatorio.`).max(max, `${label}: máximo ${max} caracteres.`);
const monthSchema = z
  .string()
  .trim()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Mes inválido; use AAAA-MM.');
const idSchema = z.number().int().positive();

export const idParamsSchema = z.object({ id: z.coerce.number().int().positive() });
const targetSchema = z.number('Indique la meta.').min(0, 'La meta no puede ser negativa.').max(1_000_000);

const indicatorFields = z.object({
  number: z.number('Indique el número.').int().min(1, 'El número va del 1 al 999.').max(999, 'El número va del 1 al 999.'),
  name: text('Nombre', 200),
  process: z.enum(PROCESSES, 'Elija el proceso.'),
  objective: text('Objetivo de calidad', 500),
  formula: text('Fórmula de cálculo', 500),
  direction: z.enum(['HIGHER', 'LOWER'], 'Elija el sentido de la meta.'),
  frequency: z.enum(['MONTHLY', 'QUARTERLY', 'ANNUAL'], 'Elija la periodicidad.'),
  kind: z.enum(['PERCENT', 'AVERAGE', 'COUNT'], 'Elija el tipo de resultado.'),
  unit: z.string().trim().max(20, 'Unidad: máximo 20 caracteres.'),
  responsible_label: text('Responsable del seguimiento', 200),
  data_source: text('Fuente de los datos', 500),
  capture_notes: z.string().trim().max(1000, 'Cómo se captura: máximo 1000 caracteres.'),
  numerator_label: text('Numerador', 200),
  denominator_label: z.string().trim().max(200, 'Denominador: máximo 200 caracteres.').nullable(),
  default_denominator: z.number().positive('El denominador por defecto debe ser mayor que cero.').max(1_000_000).nullable(),
  yellow_from: z.number('Indique desde qué cumplimiento es amarillo.').min(1, 'El amarillo va de 1 a 100 %.').max(100, 'El amarillo va de 1 a 100 %.'),
  allow_progress: z.boolean(),
  is_active: z.boolean(),
});

type IndicatorShape = Pick<z.infer<typeof indicatorFields>, 'kind' | 'denominator_label' | 'default_denominator' | 'unit'>;

/** Un conteo no lleva denominador, y un porcentaje siempre se expresa en %. */
const normalizeShape = <T extends IndicatorShape>(input: T): T => ({
  ...input,
  unit: input.kind === 'PERCENT' ? '%' : input.unit,
  denominator_label: input.kind === 'COUNT' ? null : input.denominator_label,
  default_denominator: input.kind === 'COUNT' ? null : input.default_denominator,
});
const hasDenominator = (input: IndicatorShape) => input.kind === 'COUNT' || Boolean(input.denominator_label);
const denominatorIssue = { message: 'Denominador: es obligatorio.', path: ['denominator_label'] };

export const updateIndicatorSchema = indicatorFields.refine(hasDenominator, denominatorIssue).transform(normalizeShape);

export const createIndicatorSchema = indicatorFields
  .extend({ target: targetSchema, valid_from: monthSchema })
  .refine(hasDenominator, denominatorIssue)
  .transform(normalizeShape);

export const setTargetSchema = z.object({ target: targetSchema, valid_from: monthSchema });

export const branchQuerySchema = z.object({ branch_id: z.coerce.number().int().positive() });

/** Solo se cambia lo que se envía; `due_days: null` quita el plazo. */
export const setBranchIndicatorsSchema = z
  .object({
    branch_id: idSchema,
    indicator_ids: z.array(idSchema).min(1, 'Elija al menos un indicador.').max(100),
    is_active: z.boolean().optional(),
    due_days: z.number().int().min(1, 'El plazo va de 1 a 365 días.').max(365, 'El plazo va de 1 a 365 días.').nullable().optional(),
    start_month: monthSchema.optional(),
    responsible_ids: z.array(z.uuid()).max(20, 'Máximo 20 responsables.').optional(),
  })
  .refine(
    (input) => [input.is_active, input.due_days, input.start_month, input.responsible_ids].some((value) => value !== undefined),
    'No hay cambios por guardar.',
  );

export const captureQuerySchema = branchQuerySchema.extend({ year: z.coerce.number().int().min(2020).max(2100) });

export const comparisonQuerySchema = captureQuerySchema.pick({ year: true });

/** Ficha en PDF: de un indicador de la unidad o, sin él, de todos. */
export const sheetQuerySchema = captureQuerySchema.extend({ branch_indicator_id: z.coerce.number().int().positive().optional() });

const amountSchema = (label: string) =>
  z.number(`Capture ${label}.`).min(0, `${label}: no puede ser negativo.`).max(999_999_999, `${label}: número demasiado grande.`);

export const saveResultSchema = z.object({
  branch_indicator_id: idSchema,
  period: monthSchema,
  numerator: amountSchema('el numerador'),
  denominator: amountSchema('el denominador').nullable(),
  notes: z.string().trim().max(2000, 'Observación: máximo 2000 caracteres.').nullable(),
  reason: z.string().trim().max(500, 'Motivo: máximo 500 caracteres.').nullable(),
  /** Versión que se estaba viendo; null = aún no había captura. */
  version: z.number().int().positive().nullable(),
});

export const openUnlockSchema = z.object({
  branch_indicator_id: idSchema,
  period: monthSchema,
  close_date: z.iso.date('Fecha límite inválida.'),
  reason: z.string().trim().min(10, 'Explique el motivo (al menos 10 caracteres).').max(500, 'Motivo: máximo 500 caracteres.'),
});

export type Frequency = z.infer<typeof indicatorFields>['frequency'];
export type IndicatorKind = z.infer<typeof indicatorFields>['kind'];
export type Direction = z.infer<typeof indicatorFields>['direction'];
export type UpdateIndicatorInput = z.infer<typeof updateIndicatorSchema>;
export type CreateIndicatorInput = z.infer<typeof createIndicatorSchema>;
export type SetTargetInput = z.infer<typeof setTargetSchema>;
export type SetBranchIndicatorsInput = z.infer<typeof setBranchIndicatorsSchema>;
export type SaveResultInput = z.infer<typeof saveResultSchema>;
export type OpenUnlockInput = z.infer<typeof openUnlockSchema>;
