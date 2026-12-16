import { deleteBiometrics, listRetention } from '../../services/attendance/retention.service';
import { handle, idParam, userIdOf } from './vacation-http';

export const listRetentionController = handle('No se pudo consultar la conservación de datos', async (_req, res) => {
  res.json(await listRetention());
});

export const deleteBiometricsController = handle('No se pudieron eliminar los biométricos', async (req, res) => {
  res.json({ row: await deleteBiometrics(idParam(req), (req.body as { reason: string }).reason, userIdOf(req)) });
});
