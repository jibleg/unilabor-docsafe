import {
  captureParamsSchema,
  captureQuerySchema,
  type SaveCaptureInput,
} from '../../schemas/analytical/capture.schema';
import {
  getCaptureSheet,
  getMonthResults,
  listCaptureBranches,
  saveCapture,
} from '../../services/analytical/capture.service';
import { handle, parseInput } from './analytical-http';

export const listCaptureBranchesController = handle(
  async (req) => ({ branches: await listCaptureBranches(req.user!.id) }),
  'No se pudieron obtener las sucursales.',
);

export const getCaptureSheetController = handle(async (req) => {
  const { branch_id, month } = parseInput(captureQuerySchema, req.query);
  return { items: await getCaptureSheet(req.user!.id, branch_id, month) };
}, 'No se pudo obtener la hoja de captura.');

export const saveCaptureController = handle(async (req) => {
  const { id, month } = parseInput(captureParamsSchema, req.params);
  return { item: await saveCapture(req.user!.id, id, month, req.body as SaveCaptureInput) };
}, 'No se pudo guardar la captura.');

export const getMonthResultsController = handle(async (req) => {
  const { branch_id, month } = parseInput(captureQuerySchema, req.query);
  return { items: await getMonthResults(branch_id, month) };
}, 'No se pudieron obtener los resultados.');
