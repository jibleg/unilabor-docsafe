import { z } from 'zod';
import { normalizeCurp } from '../../services/attendance/identity';

/** CURP leidas de los expedientes. Cada fila se valida en el servicio: una mala no detiene a las demas. */
export const curpBatchSchema = z.object({
  items: z
    .array(z.object({ employee_id: z.number().int().positive(), curp: z.string().max(40).transform(normalizeCurp) }))
    .min(1, 'Elige al menos un colaborador.')
    .max(500),
});

export type CurpBatchInput = z.infer<typeof curpBatchSchema>;
