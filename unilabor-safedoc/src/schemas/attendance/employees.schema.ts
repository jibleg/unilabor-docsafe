import { z } from 'zod';
import { DEVICE_NUMBER_MESSAGE, DEVICE_NUMBER_PATTERN } from '../../services/attendance/device-number';
import { isValidCurp, normalizeCurp } from '../../services/attendance/identity';
import { employerAssignmentSchema } from './employers.schema';
import { isoDateSchema } from './holidays.schema';

export const deviceNumberSchema = z
  .string()
  .trim()
  .regex(DEVICE_NUMBER_PATTERN, DEVICE_NUMBER_MESSAGE);

const boolText = z.enum(['true', 'false']).transform((text) => text === 'true');

/** Ordenes permitidos en la lista; su SQL vive en services/attendance/employee-sort.ts. */
export const EMPLOYEE_SORTS = ['name_asc', 'name_desc', 'number_asc', 'number_desc', 'seniority_asc', 'seniority_desc'] as const;
export type EmployeeSort = (typeof EMPLOYEE_SORTS)[number];

export const employeesQuerySchema = z.object({
  branch_id: z.coerce.number().int().positive().optional(),
  enabled: boolText.optional(),
  search: z.string().trim().max(100).optional(),
  sync_status: z.enum(['not_applicable', 'pending', 'synced', 'error']).optional(),
  without_schedule: boolText.optional(),
  employer_id: z.coerce.number().int().positive().optional(),
  without_employer: boolText.optional(),
  without_curp: boolText.optional(),
  without_notice: boolText.optional(),
  include_inactive: boolText.optional(),
  sort: z.enum(EMPLOYEE_SORTS).default('name_asc'),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().optional(),
});

export const employeesSummaryQuerySchema = z.object({
  branch_id: z.coerce.number().int().positive().optional(),
});

export const employeeIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const nextNumberQuerySchema = z.object({
  branch_id: z.coerce.number().int().positive(),
});

export const updateEmployeeProfileSchema = z
  .object({
    is_enabled: z.boolean().optional(),
    device_employee_number: deviceNumberSchema.nullable().optional(),
    branch_id: z.number().int().positive().nullable().optional(),
    hire_date: isoDateSchema.nullable().optional(),
    /** Requiere ATTENDANCE.IDENTITY.MANAGE. */
    curp: z
      .string()
      .transform(normalizeCurp)
      .refine(isValidCurp, 'CURP inválida: revisa los 18 caracteres.')
      .nullable()
      .optional(),
    employer: employerAssignmentSchema.optional(),
    /** Regla de horas extra desde una fecha; 'global' vuelve a la general. */
    overtime_rule: z.object({ rule: z.enum(['global', 'authorized', 'automatic']), start_date: isoDateSchema }).optional(),
    /** Relojes (sucursales) adicionales donde se registra, ademas de su sucursal base (ej. choferes). */
    extra_branch_ids: z.array(z.number().int().positive()).max(100).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, 'No hay cambios que guardar.');

export type UpdateEmployeeProfileInput = z.infer<typeof updateEmployeeProfileSchema>;
export type EmployeesQuery = z.infer<typeof employeesQuerySchema>;
