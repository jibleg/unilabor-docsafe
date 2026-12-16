import { z } from 'zod';
import {
  isValidEmployerRegistration,
  isValidTaxId,
  normalizeEmployerRegistration,
  normalizeTaxId,
} from '../../services/attendance/identity';
import { isoDateSchema } from './holidays.schema';

export const employerSchema = z
  .object({
    person_type: z.enum(['individual', 'company']),
    legal_name: z.string().trim().min(3, 'Escribe el nombre o razón social.').max(200),
    tax_id: z.string().transform(normalizeTaxId),
    employer_registration: z
      .string()
      .transform(normalizeEmployerRegistration)
      .transform((value) => value || null)
      .nullable()
      .refine((value) => value === null || isValidEmployerRegistration(value), 'Registro patronal inválido (11 caracteres).'),
    is_active: z.boolean(),
  })
  .refine((body) => isValidTaxId(body.tax_id, body.person_type), {
    path: ['tax_id'],
    message: 'RFC inválido: 13 caracteres para persona física, 12 para persona moral.',
  });

/** Patron de un colaborador desde una fecha. */
export const employerAssignmentSchema = z.object({
  employer_id: z.number().int().positive(),
  start_date: isoDateSchema,
});

export const assignEmployerSchema = employerAssignmentSchema.extend({
  employee_ids: z.array(z.number().int().positive()).min(1, 'Elige al menos un colaborador.').max(500),
});

export type EmployerInput = z.infer<typeof employerSchema>;
export type EmployerAssignment = z.infer<typeof employerAssignmentSchema>;
export type AssignEmployerInput = z.infer<typeof assignEmployerSchema>;
