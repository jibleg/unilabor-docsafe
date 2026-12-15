import { captureWindowsQuerySchema, type OpenExtensionsInput, type SetCaptureWindowsInput } from '../../schemas/analytical/capture-window.schema';
import { idParamsSchema } from '../../schemas/analytical/catalog.schema';
import { endExtension, listCaptureWindows, openExtensions, setCaptureWindows } from '../../services/analytical/capture-window.service';
import { handle, parseInput } from './analytical-http';

export const listCaptureWindowsController = handle(async (req) => {
  const { branch_id, month } = parseInput(captureWindowsQuerySchema, req.query);
  return { items: await listCaptureWindows(branch_id, month) };
}, 'No se pudieron obtener los periodos de captura.');

export const setCaptureWindowsController = handle(
  async (req) => setCaptureWindows(req.user!.id, req.body as SetCaptureWindowsInput),
  'No se pudo guardar el periodo de captura.',
);

export const openExtensionsController = handle(
  async (req) => openExtensions(req.user!.id, req.body as OpenExtensionsInput),
  'No se pudo abrir la captura.',
  201,
);

export const endExtensionController = handle(
  async (req) => endExtension(req.user!.id, parseInput(idParamsSchema, req.params).id),
  'No se pudo cerrar la apertura extraordinaria.',
);
