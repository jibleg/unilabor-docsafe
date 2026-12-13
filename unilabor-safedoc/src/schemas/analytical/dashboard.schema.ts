import { z } from 'zod';

/** Tablero anual del ANA-REG-053 (etapa 6). */
export const dashboardQuerySchema = z.object({
  branch_id: z.coerce.number().int().positive(),
  year: z.coerce.number().int().min(2020).max(2100),
});

/** Panorama de todas las sedes (Direccion). */
export const overviewQuerySchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100),
});
