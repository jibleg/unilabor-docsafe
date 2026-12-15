import type { Response } from 'express';
import {
  branchQuerySchema,
  captureQuerySchema,
  comparisonQuerySchema,
  idParamsSchema,
  saveResultSchema,
  sheetQuerySchema,
  type CreateIndicatorInput,
  type OpenUnlockInput,
  type SaveResultInput,
  type SetBranchIndicatorsInput,
  type SetTargetInput,
  type UpdateIndicatorInput,
} from '../schemas/quality-indicators.schema';
import { getBoard, getComparison, getIndicatorSheetPdf } from '../services/quality-indicators/board.service';
import { listBranches, listBranchSettings, listCandidates, setBranchIndicators } from '../services/quality-indicators/branch-settings.service';
import { endUnlock, getCaptureSheet, getResultHistory, listCaptureBranches, listMeasuredBranches, openUnlock, saveResult } from '../services/quality-indicators/capture.service';
import { createIndicator, listCatalog, setTarget, updateIndicator } from '../services/quality-indicators/catalog.service';
import type { AuthRequest } from '../types';
import { handle, handleAnalyticalError, parseInput } from './analytical/analytical-http';

const historyQuerySchema = saveResultSchema.pick({ period: true });

export const getConfigurationController = handle(async () => {
  const [indicators, branches, candidates] = await Promise.all([listCatalog(), listBranches(), listCandidates()]);
  return { indicators, branches, candidates };
}, 'No se pudo obtener la configuración de indicadores.');

export const createIndicatorController = handle(
  async (req) => createIndicator(req.user!.id, req.body as CreateIndicatorInput),
  'No se pudo crear el indicador.',
  201,
);

export const updateIndicatorController = handle(
  async (req) => updateIndicator(req.user!.id, parseInput(idParamsSchema, req.params).id, req.body as UpdateIndicatorInput),
  'No se pudo guardar el indicador.',
);

export const setTargetController = handle(
  async (req) => setTarget(req.user!.id, parseInput(idParamsSchema, req.params).id, req.body as SetTargetInput),
  'No se pudo guardar la meta.',
);

export const listBranchSettingsController = handle(
  async (req) => ({ items: await listBranchSettings(parseInput(branchQuerySchema, req.query).branch_id) }),
  'No se pudo obtener la configuración de la unidad.',
);

export const setBranchIndicatorsController = handle(
  async (req) => setBranchIndicators(req.user!.id, req.body as SetBranchIndicatorsInput),
  'No se pudo guardar la configuración de la unidad.',
);

export const listCaptureBranchesController = handle(
  async (req) => ({ branches: await listCaptureBranches(req.user!.id) }),
  'No se pudieron obtener las unidades.',
);

export const getCaptureSheetController = handle(async (req) => {
  const { branch_id, year } = parseInput(captureQuerySchema, req.query);
  return { items: await getCaptureSheet(req.user!.id, branch_id, year) };
}, 'No se pudo obtener la captura.');

export const saveResultController = handle(
  async (req) => ({ item: await saveResult(req.user!.id, req.body as SaveResultInput) }),
  'No se pudo guardar la captura.',
);

export const getResultHistoryController = handle(
  async (req) => ({
    changes: await getResultHistory(req.user!.id, parseInput(idParamsSchema, req.params).id, parseInput(historyQuerySchema, req.query).period),
  }),
  'No se pudo obtener el historial.',
);

export const openUnlockController = handle(
  async (req) => openUnlock(req.user!.id, req.body as OpenUnlockInput),
  'No se pudo autorizar la captura.',
  201,
);

export const endUnlockController = handle(
  async (req) => endUnlock(req.user!.id, parseInput(idParamsSchema, req.params).id),
  'No se pudo terminar la autorización.',
);

export const listBoardBranchesController = handle(
  async () => ({ branches: await listMeasuredBranches() }),
  'No se pudieron obtener las unidades.',
);

export const getBoardController = handle(async (req) => {
  const { branch_id, year } = parseInput(captureQuerySchema, req.query);
  return { items: await getBoard(branch_id, year) };
}, 'No se pudo obtener el tablero.');

export const getComparisonController = handle(
  async (req) => getComparison(parseInput(comparisonQuerySchema, req.query).year),
  'No se pudo obtener el comparativo.',
);

export const getIndicatorSheetController = async (req: AuthRequest, res: Response) => {
  try {
    const { branch_id, year, branch_indicator_id } = parseInput(sheetQuerySchema, req.query);
    const file = await getIndicatorSheetPdf(req.user!.id, branch_id, year, branch_indicator_id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.fileName)}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(file.body);
  } catch (error) {
    return handleAnalyticalError(res, error, 'No se pudo generar la ficha en PDF.');
  }
};
