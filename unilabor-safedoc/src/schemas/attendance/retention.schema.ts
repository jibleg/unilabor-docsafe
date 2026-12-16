import { z } from 'zod';

export const deleteBiometricsSchema = z.object({
  reason: z.string().trim().min(5, 'Indica el motivo (mínimo 5 caracteres).').max(500),
});
