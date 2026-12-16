import { z } from 'zod';
import { dayDateSchema } from './days.schema';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida (usa HH:MM).').nullish();

const rowSchema = z
  .object({ employee_id: z.number().int().positive(), in: time, break_start: time, break_end: time, out: time })
  .refine((row) => Boolean(row.in || row.break_start || row.break_end || row.out), 'Captura al menos una hora por persona.');

/** Llega como formulario con archivo: `rows` viaja en JSON. */
export const contingencySchema = z.object({
  branch_id: z.coerce.number().int().positive('Indica la sucursal.'),
  work_date: dayDateSchema,
  reason: z.string().trim().min(5, 'Indica el motivo (mínimo 5 caracteres).').max(500),
  rows: z
    .string()
    .transform((text, ctx): unknown => {
      try {
        return JSON.parse(text);
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Las horas capturadas no son válidas.' });
        return z.NEVER;
      }
    })
    .pipe(
      z
        .array(rowSchema)
        .min(1, 'Captura las horas de al menos una persona.')
        .max(200, 'Máximo 200 personas por captura.')
        .refine((rows) => new Set(rows.map((row) => row.employee_id)).size === rows.length, 'Hay una persona repetida.'),
    ),
});

export type ContingencyInput = z.infer<typeof contingencySchema>;

export const contingencySheetSchema = z.object({
  branch_id: z.coerce.number().int().positive(),
  date: dayDateSchema.optional(),
});
