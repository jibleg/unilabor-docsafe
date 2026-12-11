import { z } from 'zod';

/** Validaciones del catalogo de desempeno analitico (etapa 1). */

const nameSchema = (max: number) =>
  z.string().trim().min(2, 'El nombre es muy corto.').max(max, 'El nombre es muy largo.');
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, 'El texto es muy largo.')
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value || null));
const idSchema = z.coerce.number().int().positive();
const percentSchema = z.number().positive('Debe ser mayor a 0.').max(1000, 'Valor fuera de rango.');

export const idParamsSchema = z.object({ id: idSchema });
export const userIdParamsSchema = z.object({ userId: z.string().uuid('Usuario invalido.') });

export const includeInactiveQuerySchema = z.object({
  include_inactive: z.enum(['true', 'false']).optional(),
});

export const branchAnalytesQuerySchema = z.object({
  branch_id: idSchema.optional(),
  include_inactive: z.enum(['true', 'false']).optional(),
});

export const assetsQuerySchema = z.object({ branch_id: idSchema });

// Areas y fuentes: mismo formato (nombre, orden, activo).
export const createSimpleCatalogSchema = z.object({
  name: nameSchema(80),
  sort_order: z.number().int().min(0).max(32000).optional(),
});
export const updateSimpleCatalogSchema = z
  .object({
    name: nameSchema(80).optional(),
    sort_order: z.number().int().min(0).max(32000).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, 'No hay cambios que guardar.');

export const createAnalyteSchema = z.object({
  name: nameSchema(120),
  area_id: idSchema,
  measurement_unit: optionalText(30),
  level_count: z.union([z.literal(2), z.literal(3)]).default(2),
  notes: optionalText(500),
});
export const updateAnalyteSchema = z
  .object({
    name: nameSchema(120).optional(),
    area_id: idSchema.optional(),
    measurement_unit: optionalText(30),
    level_count: z.union([z.literal(2), z.literal(3)]).optional(),
    notes: optionalText(500),
    is_active: z.boolean().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), 'No hay cambios que guardar.');

/** Alta de uno o varios analitos en una sucursal (mismo equipo opcional para todos). */
export const createBranchAnalytesSchema = z.object({
  branch_id: idSchema,
  analyte_ids: z.array(idSchema).min(1, 'Elija al menos un analito.').max(200),
  asset_id: idSchema.nullable().optional(),
});
export const updateBranchAnalyteSchema = z
  .object({
    asset_id: idSchema.nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), 'No hay cambios que guardar.');

const monthSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mes invalido; use AAAA-MM.');

export const createLimitSchema = z.object({
  source_id: idSchema,
  valid_from: monthSchema,
  allowable_cv: percentSchema.nullable().optional().transform((value) => value ?? null),
  allowable_bias: percentSchema.nullable().optional().transform((value) => value ?? null),
  allowable_te: percentSchema,
  notes: optionalText(500),
});
export const updateLimitSchema = z
  .object({
    source_id: idSchema.optional(),
    allowable_cv: percentSchema.nullable().optional(),
    allowable_bias: percentSchema.nullable().optional(),
    allowable_te: percentSchema.optional(),
    notes: optionalText(500),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), 'No hay cambios que guardar.');

const userIdsSchema = z.array(z.string().uuid('Usuario invalido.')).max(500);
export const setBranchAnalyteAnalystsSchema = z.object({ user_ids: userIdsSchema });
export const setAnalystAssignmentsSchema = z.object({
  branch_analyte_ids: z.array(idSchema).max(1000),
});

export type CreateSimpleCatalogInput = z.infer<typeof createSimpleCatalogSchema>;
export type UpdateSimpleCatalogInput = z.infer<typeof updateSimpleCatalogSchema>;
export type CreateAnalyteInput = z.infer<typeof createAnalyteSchema>;
export type UpdateAnalyteInput = z.infer<typeof updateAnalyteSchema>;
export type CreateBranchAnalytesInput = z.infer<typeof createBranchAnalytesSchema>;
export type UpdateBranchAnalyteInput = z.infer<typeof updateBranchAnalyteSchema>;
export type CreateLimitInput = z.infer<typeof createLimitSchema>;
export type UpdateLimitInput = z.infer<typeof updateLimitSchema>;
