import { z } from 'zod';
import { dayDateSchema } from './days.schema';

const scope = {
  employer_id: z.coerce.number().int().positive(),
  from: dayDateSchema,
  to: dayDateSchema,
  branch_id: z.coerce.number().int().positive().optional(),
  employee_id: z.coerce.number().int().positive().optional(),
};

export const laborRecordScopeSchema = z.object(scope);
export type LaborRecordScopeInput = z.infer<typeof laborRecordScopeSchema>;

export const laborRecordListSchema = z.object({
  employer_id: scope.employer_id.optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().optional(),
});

export const laborRecordFormatSchema = z.enum(['pdf', 'csv', 'json']);
