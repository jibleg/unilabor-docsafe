import { z } from 'zod';

/** Validaciones de la captura mensual de indicadores (etapa 2). */

/**
 * PEER_UNRECORDED = grupo par del mes o acumulado de 6 meses, sin registro de
 * cual: solo lo trae el historico importado; la captura no puede asignarlo
 * (se valida en el servicio contra lo ya guardado).
 */
export const MEAN_SOURCES = ['PEER_MONTH', 'PEER_CUMULATIVE', 'METHOD_MONTH', 'METHOD_CUMULATIVE', 'PEER_UNRECORDED'] as const;
export type MeanSource = (typeof MEAN_SOURCES)[number];

const monthSchema = z
  .string()
  .trim()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Mes invalido; use AAAA-MM.');

export const captureQuerySchema = z.object({
  branch_id: z.coerce.number().int().positive(),
  month: monthSchema,
});

export const captureParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  month: monthSchema,
});

const levelSchema = z
  .object({
  level: z.number().int().min(1).max(3),
  cv: z.number().positive('El CV debe ser mayor a 0.').max(1000, 'CV fuera de rango.'),
  mean: z.number().finite(),
  group_mean: z
    .number()
    .finite()
    .refine((value) => value !== 0, 'La media del grupo no puede ser 0.'),
  mean_source: z.enum(MEAN_SOURCES),
  group_n: z.number().int().min(0).max(10_000_000).nullable().optional().transform((value) => value ?? null),
  lot: z
    .string()
    .trim()
    .max(60, 'Lote muy largo.')
    .nullable()
    .optional()
    .transform((value) => value || null),
  notes: z
    .string()
    .trim()
    .max(500, 'Observacion muy larga.')
    .nullable()
    .optional()
    .transform((value) => value || null),
  })
  // ANA-PRC-003 p. 37: el grupo par mensual solo vale con 100 datos o mas; sin n no se puede verificar.
  .refine((level) => level.mean_source !== 'PEER_MONTH' || level.group_n !== null, {
    message: 'Con grupo par mensual indique el numero de datos del grupo (n).',
    path: ['group_n'],
  });

export const saveCaptureSchema = z
  .object({
    levels: z.array(levelSchema).min(1, 'Capture al menos un nivel.').max(3),
    reason: z
      .string()
      .trim()
      .max(300, 'Motivo muy largo.')
      .nullable()
      .optional()
      .transform((value) => value || null),
  })
  .refine((body) => new Set(body.levels.map((l) => l.level)).size === body.levels.length, 'Hay niveles repetidos.');

export type LevelCaptureInput = z.infer<typeof levelSchema>;
export type SaveCaptureInput = z.infer<typeof saveCaptureSchema>;
