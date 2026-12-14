import { z } from 'zod';

/** Validaciones del mes sin datos con justificacion. */

export const NO_DATA_REASON_CODES = ['EQUIPMENT_DOWN', 'NO_CONTROL_MATERIAL', 'NO_REAGENT', 'OTHER'] as const;

export const registerNoDataSchema = z.object({
  branch_id: z.number().int().positive(),
  month: z
    .string()
    .trim()
    .regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Mes invalido; use AAAA-MM.'),
  branch_analyte_ids: z.array(z.number().int().positive()).min(1, 'Elija al menos un analito.').max(200),
  reason: z.enum(NO_DATA_REASON_CODES, { message: 'Elija el motivo.' }),
  explanation: z
    .string()
    .trim()
    .min(10, 'Explique el motivo (al menos 10 caracteres).')
    .max(1000, 'Explicación muy larga.'),
  asset_id: z.number().int().positive().nullable().optional().transform((value) => value ?? null),
});

export const voidNoDataSchema = z.object({
  reason: z.string().trim().min(5, 'Indique por qué se anula (al menos 5 caracteres).').max(500, 'Motivo muy largo.'),
});

export const noDataParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type RegisterNoDataInput = z.infer<typeof registerNoDataSchema>;
export type VoidNoDataInput = z.infer<typeof voidNoDataSchema>;
