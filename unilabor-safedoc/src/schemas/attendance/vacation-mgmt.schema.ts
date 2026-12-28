import { z } from 'zod';
import { dateString, optional, positiveId } from './incidents.schema';

/** Entradas de la gestion de vacaciones (tablero de RH y Mis vacaciones). */

const dateList = z.array(dateString).max(120, 'Maximo 120 dias por tramite');
const page = z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).optional().default(1));
const limit = z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).max(200).optional().default(30));
const csv = <T extends z.ZodType>(item: T) =>
  z.preprocess((value) => (typeof value === 'string' && value ? value.split(',') : value === '' ? undefined : value), z.array(item).optional());
const boolQuery = z.preprocess((value) => value === 'true' || value === '1' || value === true, z.boolean()).optional();

export const requestKindEnum = z.enum(['request', 'privileged_change', 'force_majeure']);
export const statusEnum = z.enum(['submitted', 'approved', 'partially_approved', 'rejected', 'cancelled', 'applied']);
const anyKindEnum = z.enum(['request', 'privileged_change', 'force_majeure', 'authority_move', 'direct_assignment']);

export const draftSchema = z.object({
  kind: requestKindEnum,
  add_days: dateList.default([]),
  remove_days: dateList.default([]),
});

export const submitSchema = draftSchema.extend({
  reason: optional(z.string().trim().max(1000)),
  substitute_employee_id: optional(positiveId),
  parent_request_id: optional(positiveId),
  signature: z.string().min(100, 'Traza tu firma para enviar la solicitud').max(3_000_000),
});

/** RH captura a nombre del colaborador (formato en papel): la firma es opcional. */
export const submitOnBehalfSchema = submitSchema.extend({
  employee_id: positiveId,
  signature: optional(z.string().max(3_000_000)),
});

export const previewOnBehalfSchema = draftSchema.extend({
  employee_id: positiveId,
  kind: anyKindEnum,
});

export const authoritySchema = z.object({
  employee_id: positiveId,
  kind: z.enum(['authority_move', 'direct_assignment']),
  add_days: dateList.default([]),
  remove_days: dateList.default([]),
  reason: z.string().trim().min(5, 'Escribe el motivo (minimo 5 caracteres)').max(1000),
});

export const resolveSchema = z.object({
  decisions: z
    .array(z.object({ date: dateString, operation: z.enum(['add', 'remove']), approve: z.boolean() }))
    .min(1, 'Decide al menos un dia')
    .max(240),
  notes: optional(z.string().trim().max(1000)),
  advance: z.boolean().default(false),
});

export const listRequestsQuerySchema = z.object({
  semester_id: optional(positiveId),
  status: csv(statusEnum),
  kind: csv(anyKindEnum),
  branch_id: optional(positiveId),
  employee_id: optional(positiveId),
  search: optional(z.string().trim().max(100)),
  sort: optional(z.enum(['name_asc', 'name_desc', 'seniority_asc', 'seniority_desc'])),
  page,
  limit,
});

export const listEmployeesQuerySchema = z.object({
  semester_id: positiveId,
  branch_id: optional(positiveId),
  search: optional(z.string().trim().max(100)),
  only_missing_data: boolQuery,
  only_without_request: boolQuery,
  page,
  limit,
});

export const semesterQuerySchema = z.object({
  semester_id: positiveId,
  branch_id: optional(positiveId),
  position_key: optional(z.string().trim().max(200)),
});

export const createSemesterSchema = z.object({
  year: z.coerce.number().int().min(2025).max(2100),
  half: z.union([z.literal(1), z.literal(2)]),
});

export const windowSchema = z.object({
  window_opens_on: dateString,
  window_closes_on: dateString,
  window2_opens_on: z.union([dateString, z.null()]).optional(),
  window2_closes_on: z.union([dateString, z.null()]).optional(),
  share_percent: optional(z.coerce.number().int().min(1).max(100)),
  notes: optional(z.string().trim().max(1000)),
});

/** «Calcular vacaciones» del año: crea sus dos semestres y calcula derecho y cupo. */
export const yearCalculateSchema = z.object({
  year: z.coerce.number().int().min(2025).max(2100),
});

export const allotmentAdjustSchema = z.object({
  adjustment: z.number().min(-60).max(60).refine((value) => Math.abs(value * 2 - Math.round(value * 2)) < 1e-9, 'En pasos de 0.5 dias'),
  reason: z.string().trim().min(5, 'Escribe el motivo del ajuste (minimo 5 caracteres)').max(500),
});

/** Mover dias de cupo entre los dos semestres del mismo año (sin tope; RH decide). */
export const allotmentTransferSchema = z.object({
  employee_id: positiveId,
  from_semester_id: positiveId,
  to_semester_id: positiveId,
  days: z
    .number()
    .positive('Indica cuantos dias mover')
    .max(365)
    .refine((value) => Math.abs(value * 2 - Math.round(value * 2)) < 1e-9, 'En pasos de 0.5 dias'),
  reason: z.string().trim().min(5, 'Escribe el motivo del movimiento (minimo 5 caracteres)').max(500),
});

export const calendarDaySchema = z.object({
  day_date: dateString,
  end_date: optional(dateString),
  kind: z.enum(['collective', 'blocked', 'position_blocked', 'evaluation', 'dg_blocked']),
  label: z.string().trim().min(3, 'Escribe una descripcion (minimo 3 caracteres)').max(200),
  position_keys: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
  branch_ids: z.array(positiveId).max(20).optional(),
  /** Solo dias colectivos: false = otorgado por el DG sin descontar vacaciones. */
  deducts_vacation: z.boolean().optional(),
});

/** Cambia si uno o varios dias colectivos descuentan vacaciones. */
export const calendarDaysDeductionSchema = z.object({
  ids: z.array(positiveId).min(1, 'Elige al menos un dia').max(400, 'Maximo 400 dias por cambio'),
  deducts_vacation: z.boolean({ message: 'Indica si descuenta vacaciones' }),
});

/** Retiro de varios dias del catalogo de una vez (p. ej. un rango completo). */
export const calendarDaysRetireSchema = z.object({
  ids: z.array(positiveId).min(1, 'Elige al menos un dia').max(400, 'Maximo 400 dias por retiro'),
});

export const documentPreviewQuerySchema = z.object({
  days: z.enum(['authorized', 'requested', 'both']).default('authorized'),
  branch_id: z.coerce.number().int().positive().optional(),
  director_employee_id: z.coerce.number().int().positive().optional(),
});

export const calendarRangeQuerySchema = z.object({ from: dateString, to: dateString });

export const privilegeSchema = z.object({
  employee_id: positiveId,
  reason: z.string().trim().min(5, 'Escribe el motivo del privilegio (minimo 5 caracteres)').max(500),
  valid_until: optional(dateString),
});

export const reasonSchema = z.object({
  reason: z.string().trim().min(5, 'Escribe el motivo (minimo 5 caracteres)').max(500),
});

/** Cupo por puesto: global (todas las sucursales). */
export const positionQuotaSchema = z.object({
  position_key: z.string().trim().min(1).max(200),
  max_simultaneous: z.coerce.number().int().min(1).max(50),
});

/** Puesto principal del colaborador (catalogo); null lo quita. */
export const primaryPositionSchema = z.object({
  position_id: z.union([positiveId, z.null()]),
});

export const documentSchema = z.object({
  doc_type: z.enum(['calendar', 'addendum']),
  director_employee_id: positiveId,
});

export const accountingSchema = z.object({ period_from: dateString, period_to: dateString });

export const accountingSendSchema = z.object({
  email: z.string().trim().max(200).email('Escribe un correo válido.'),
  message: z.string().trim().max(1000).default(''),
});

export const certificateQuerySchema = z.object({ year: z.coerce.number().int().min(2020).max(2100) });

// --- Importacion del Excel de vacaciones (asistente de RH) ----------------------

const importDays = z
  .number()
  .min(0)
  .max(60)
  .refine((value) => Math.abs(value * 2 - Math.round(value * 2)) < 1e-9, 'En pasos de 0.5 dias');

export const vacationImportApplySchema = z.object({
  year: z.number().int().min(2025).max(2100),
  file_name: z.string().trim().min(1).max(200),
  rows: z
    .array(
      z.object({
        employee_id: z.number().int().positive(),
        row_number: z.number().int().positive(),
        free_h1: importDays,
        free_h2: importDays,
        special_reason: z.string().trim().min(5, 'Escribe el motivo del criterio especial (minimo 5 caracteres)').max(300).nullish(),
      }),
    )
    .min(1, 'No hay filas para importar')
    .max(1000),
  excluded: z
    .array(z.object({ row_number: z.number().int().positive(), name: z.string().max(200), email: z.string().max(200), reason: z.string().max(300) }))
    .max(1000)
    .default([]),
});

export const vacationImportYearQuerySchema = z.object({
  year: z.coerce.number().int().min(2025).max(2100).optional(),
});
