import { Router } from 'express';
import {
  createIndicatorController,
  endUnlockController,
  getBoardController,
  getCaptureSheetController,
  getComparisonController,
  getConfigurationController,
  getIndicatorSheetController,
  getResultHistoryController,
  listBoardBranchesController,
  listBranchSettingsController,
  listCaptureBranchesController,
  openUnlockController,
  saveResultController,
  setBranchIndicatorsController,
  setTargetController,
  updateIndicatorController,
} from '../controllers/quality-indicators.controller';
import { requirePermission, verifyToken } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  createIndicatorSchema,
  openUnlockSchema,
  saveResultSchema,
  setBranchIndicatorsSchema,
  setTargetSchema,
  updateIndicatorSchema,
} from '../schemas/quality-indicators.schema';

/** Indicadores del SGC (SGC-REG-023), montado bajo /api/quality/indicators. */
const router = Router();
router.use(verifyToken);

const READ = requirePermission('QUALITY.INDICATORS.READ');
const MANAGE = requirePermission('QUALITY.INDICATORS.MANAGE');
const UNLOCK = requirePermission('QUALITY.INDICATORS.UNLOCK');
// Ver la hoja: quien captura (solo lo suyo), quien administra y quien autoriza fuera de plazo.
const SHEET = requirePermission(['QUALITY.INDICATORS.CAPTURE', 'QUALITY.INDICATORS.MANAGE', 'QUALITY.INDICATORS.UNLOCK']);
const CAPTURE = requirePermission(['QUALITY.INDICATORS.CAPTURE', 'QUALITY.INDICATORS.MANAGE']);

router.get('/board/branches', READ, listBoardBranchesController);
router.get('/board', READ, getBoardController);
router.get('/board/comparison', READ, getComparisonController);
router.get('/board/sheet', READ, getIndicatorSheetController);

router.get('/configuration', MANAGE, getConfigurationController);
router.post('/', MANAGE, validate(createIndicatorSchema), createIndicatorController);
router.put('/branch-settings', MANAGE, validate(setBranchIndicatorsSchema), setBranchIndicatorsController);
router.get('/branch-settings', MANAGE, listBranchSettingsController);
router.put('/:id/target', MANAGE, validate(setTargetSchema), setTargetController);

router.get('/capture/branches', SHEET, listCaptureBranchesController);
router.get('/capture', SHEET, getCaptureSheetController);
router.put('/capture', CAPTURE, validate(saveResultSchema), saveResultController);
router.get('/capture/:id/history', SHEET, getResultHistoryController);
router.post('/unlocks', UNLOCK, validate(openUnlockSchema), openUnlockController);
router.post('/unlocks/:id/end', UNLOCK, endUnlockController);

router.put('/:id', MANAGE, validate(updateIndicatorSchema), updateIndicatorController);

export default router;
