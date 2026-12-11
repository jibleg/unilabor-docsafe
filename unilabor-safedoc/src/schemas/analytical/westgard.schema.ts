import { z } from 'zod';

/** Versiones de la tabla sigma -> reglas de control (ANA-PRC-003). */

const monthSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mes invalido; use AAAA-MM.');
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, 'El texto es muy largo.')
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value || null));

const tierSchema = z.object({
  level_count: z.union([z.literal(2), z.literal(3)]),
  min_sigma: z.number().min(0, 'La sigma minima no puede ser negativa.').max(20, 'Sigma fuera de rango.').nullable(),
  rules: z.string().trim().min(2, 'Escriba las reglas.').max(80, 'Reglas demasiado largas.'),
  n: z.number().int().min(1).max(20),
  r: z.number().int().min(1).max(10),
});

/** Por cada numero de niveles: un solo renglon «por debajo» (min_sigma null) y umbrales distintos. */
const tiersSchema = z
  .array(tierSchema)
  .min(2)
  .max(20)
  .superRefine((tiers, ctx) => {
    for (const levelCount of [2, 3] as const) {
      const group = tiers.filter((tier) => tier.level_count === levelCount);
      if (group.filter((tier) => tier.min_sigma === null).length !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Con ${levelCount} niveles debe haber exactamente un renglon «menor a todos los umbrales».`,
        });
      }
      const thresholds = group.map((tier) => tier.min_sigma).filter((value) => value !== null);
      if (new Set(thresholds).size !== thresholds.length) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Con ${levelCount} niveles hay umbrales de sigma repetidos.` });
      }
    }
  });

export const createWestgardPolicySchema = z.object({
  document_code: z.string().trim().min(3).max(40).default('ANA-PRC-003'),
  document_version: z.string().trim().min(1, 'Indique la version del documento.').max(60),
  valid_from: monthSchema,
  notes: optionalText(500),
  tiers: tiersSchema,
});

export const updateWestgardPolicySchema = z
  .object({
    document_code: z.string().trim().min(3).max(40).optional(),
    document_version: z.string().trim().min(1).max(60).optional(),
    notes: optionalText(500),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), 'No hay cambios que guardar.');

export type CreateWestgardPolicyInput = z.infer<typeof createWestgardPolicySchema>;
export type UpdateWestgardPolicyInput = z.infer<typeof updateWestgardPolicySchema>;
