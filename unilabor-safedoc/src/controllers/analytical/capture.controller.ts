import {
  captureParamsSchema,
  captureQuerySchema,
  type SaveCaptureInput,
} from '../../schemas/analytical/capture.schema';
import { evaluateBranchAnalyte } from '../../services/analytical/capture.service';
import { syncAfterCapture } from '../../services/analytical/followup-sync.service';
import {
  getCaptureSheet,
  getMonthResults,
  listCaptureBranches,
  saveCapture,
} from '../../services/analytical/capture.service';
import { getCaptureHistory } from '../../services/analytical/capture-history.service';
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
  const saved = await saveCapture(req.user!.id, id, month, req.body as SaveCaptureInput);
  // Las alertas del mes (y de los que dependen de el) pasan a seguimiento; se devuelve ya con su estado.
  if (!(await syncAfterCapture(id, month, req.user!.id))) return { item: saved };
  return { item: (await evaluateBranchAnalyte(id, [month])).get(month) ?? saved };
}, 'No se pudo guardar la captura.');

export const getMonthResultsController = handle(async (req) => {
  const { branch_id, month } = parseInput(captureQuerySchema, req.query);
  return { items: await getMonthResults(branch_id, month) };
}, 'No se pudieron obtener los resultados.');

export const getCaptureHistoryController = handle(async (req) => {
  const { id, month } = parseInput(captureParamsSchema, req.params);
  return { history: await getCaptureHistory(req.user!.id, id, month) };
}, 'No se pudo obtener el historial de correcciones.');
