import { Router } from 'express';
import {
  createAnalyteController,
  createAreaController,
  createBranchAnalytesController,
  createLimitController,
  createSourceController,
  listAnalystAssignmentsController,
  listAnalystCandidatesController,
  listAnalytesController,
  listAssetsController,
  listBranchAnalytesController,
  deleteAreaController,
  listCatalogsController,
  listLimitsController,
  setAnalystAssignmentsController,
  setBranchAnalyteAnalystsController,
  updateAnalyteController,
  updateAreaController,
  updateBranchAnalyteController,
  updateLimitController,
  updateSourceController,
} from '../controllers/analytical/catalog.controller';
import {
  getCaptureHistoryController,
  getCaptureSheetController,
  getMonthResultsController,
  listCaptureBranchesController,
  saveCaptureController,
  registerNoDataController,
  voidNoDataController,
} from '../controllers/analytical/capture.controller';
import {
  endExtensionController,
  listCaptureWindowsController,
  openExtensionsController,
  setCaptureWindowsController,
} from '../controllers/analytical/capture-window.controller';
import { exportDashboardController, getDashboardController, getOverviewController } from '../controllers/analytical/dashboard.controller';
import {
  getClosurePdfController,
  listClosuresController,
  previewClosurePdfController,
  reopenClosureController,
  signClosureController,
} from '../controllers/analytical/closure.controller';
import {
  addActionController,
  addAttachmentController,
  closeFollowupController,
  getFollowupController,
  getTrendSettingsController,
  listFollowupsController,
  returnFollowupController,
  submitFollowupController,
  updateActionController,
  updateFollowupController,
  updateTrendSettingsController,
  viewAttachmentController,
  voidAttachmentController,
} from '../controllers/analytical/followup.controller';
import {
  createWestgardPolicyController,
  listWestgardPoliciesController,
  updateWestgardPolicyController,
} from '../controllers/analytical/westgard.controller';
import { requirePermission, verifyToken } from '../middlewares/auth.middleware';
import { uploadAnalyticalEvidence } from '../middlewares/upload.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  createAnalyteSchema,
  createBranchAnalytesSchema,
  createLimitSchema,
  createSimpleCatalogSchema,
  setAnalystAssignmentsSchema,
  setBranchAnalyteAnalystsSchema,
  updateAnalyteSchema,
  updateBranchAnalyteSchema,
  updateLimitSchema,
  updateSimpleCatalogSchema,
} from '../schemas/analytical/catalog.schema';
import { saveCaptureSchema } from '../schemas/analytical/capture.schema';
import { openExtensionsSchema, setCaptureWindowsSchema } from '../schemas/analytical/capture-window.schema';
import { registerNoDataSchema, voidNoDataSchema } from '../schemas/analytical/no-data.schema';
import { createWestgardPolicySchema, updateWestgardPolicySchema } from '../schemas/analytical/westgard.schema';

/** Desempeno analitico (ANA-REG-053), montado bajo /api/analytical. */
const router = Router();
router.use(verifyToken);

const READ = requirePermission('ANALYTICAL.RECORDS.READ');
const MANAGE = requirePermission('ANALYTICAL.CATALOG.MANAGE');
const CAPTURE = requirePermission('ANALYTICAL.RESULTS.CAPTURE');
const UNLOCK = requirePermission('ANALYTICAL.CAPTURE.UNLOCK');

router.get('/catalogs', READ, listCatalogsController);
router.post('/areas', MANAGE, validate(createSimpleCatalogSchema), createAreaController);
router.patch('/areas/:id', MANAGE, validate(updateSimpleCatalogSchema), updateAreaController);
router.delete('/areas/:id', MANAGE, deleteAreaController);
router.post('/sources', MANAGE, validate(createSimpleCatalogSchema), createSourceController);
router.patch('/sources/:id', MANAGE, validate(updateSimpleCatalogSchema), updateSourceController);
router.get('/assets', MANAGE, listAssetsController);

router.get('/analytes', READ, listAnalytesController);
router.post('/analytes', MANAGE, validate(createAnalyteSchema), createAnalyteController);
router.patch('/analytes/:id', MANAGE, validate(updateAnalyteSchema), updateAnalyteController);

router.get('/branch-analytes', READ, listBranchAnalytesController);
router.post('/branch-analytes', MANAGE, validate(createBranchAnalytesSchema), createBranchAnalytesController);
router.patch('/branch-analytes/:id', MANAGE, validate(updateBranchAnalyteSchema), updateBranchAnalyteController);
router.get('/branch-analytes/:id/limits', READ, listLimitsController);
router.post('/branch-analytes/:id/limits', MANAGE, validate(createLimitSchema), createLimitController);
router.patch('/limits/:id', MANAGE, validate(updateLimitSchema), updateLimitController);
router.put(
  '/branch-analytes/:id/analysts',
  MANAGE,
  validate(setBranchAnalyteAnalystsSchema),
  setBranchAnalyteAnalystsController,
);

router.get('/analysts', MANAGE, listAnalystCandidatesController);
router.get('/analysts/:userId/assignments', MANAGE, listAnalystAssignmentsController);
router.put(
  '/analysts/:userId/assignments',
  MANAGE,
  validate(setAnalystAssignmentsSchema),
  setAnalystAssignmentsController,
);

// Reglas de control (tabla sigma -> Westgard del ANA-PRC-003, versionada) ----
router.get('/westgard-policies', READ, listWestgardPoliciesController);
router.post('/westgard-policies', MANAGE, validate(createWestgardPolicySchema), createWestgardPolicyController);
router.patch('/westgard-policies/:id', MANAGE, validate(updateWestgardPolicySchema), updateWestgardPolicyController);

// Periodo de captura por analito-sucursal y aperturas extraordinarias ---------
router.get(
  '/capture-windows',
  requirePermission(['ANALYTICAL.CATALOG.MANAGE', 'ANALYTICAL.CAPTURE.UNLOCK']),
  listCaptureWindowsController,
);
router.put('/capture-windows', MANAGE, validate(setCaptureWindowsSchema), setCaptureWindowsController);
router.post('/capture-extensions', UNLOCK, validate(openExtensionsSchema), openExtensionsController);
router.post('/capture-extensions/:id/end', UNLOCK, endExtensionController);

// Captura mensual y resultados -----------------------------------------------
router.get('/capture/branches', CAPTURE, listCaptureBranchesController);
router.get('/capture', CAPTURE, getCaptureSheetController);
router.put('/capture/:id/:month', CAPTURE, validate(saveCaptureSchema), saveCaptureController);
// Mes sin datos con justificacion (quimico asignado o quien administra; lo valida el servicio).
router.post('/capture/no-data', CAPTURE, validate(registerNoDataSchema), registerNoDataController);
router.post('/capture/no-data/:id/void', CAPTURE, validate(voidNoDataSchema), voidNoDataController);
// Historial de correcciones: quien consulta resultados, o el quimico asignado (lo valida el servicio).
router.get(
  '/capture/:id/:month/changes',
  requirePermission(['ANALYTICAL.RECORDS.READ', 'ANALYTICAL.RESULTS.CAPTURE']),
  getCaptureHistoryController,
);
router.get('/results', READ, getMonthResultsController);

// Seguimiento de alertas (etapa 4). El permiso fino (quimico asignado / revisor)
// lo valida el servicio sobre cada seguimiento.
router.get('/trend-settings', READ, getTrendSettingsController);
router.put('/trend-settings', MANAGE, updateTrendSettingsController);
router.get('/followups', READ, listFollowupsController);
router.get('/followups/:id', READ, getFollowupController);
router.patch('/followups/:id', READ, updateFollowupController);
router.post('/followups/:id/submit', READ, submitFollowupController);
router.post('/followups/:id/return', READ, returnFollowupController);
router.post('/followups/:id/close', READ, closeFollowupController);
router.post('/followups/:id/actions', READ, addActionController);
router.patch('/followups/:id/actions/:childId', READ, updateActionController);
router.post('/followups/:id/attachments', READ, uploadAnalyticalEvidence.single('file'), addAttachmentController);
router.get('/followups/:id/attachments/:childId', READ, viewAttachmentController);
router.post('/followups/:id/attachments/:childId/void', READ, voidAttachmentController);

// Cierre mensual del ANA-REG-053 (etapa 5). El permiso de cada firma lo valida el servicio.
router.get('/closures', READ, listClosuresController);
router.get('/closures/preview', READ, previewClosurePdfController);
router.post('/closures/sign', READ, signClosureController);
router.post('/closures/:id/reopen', READ, reopenClosureController);
router.get('/closures/:id/pdf', READ, getClosurePdfController);

// Tablero anual por sede (etapa 6).
router.get('/dashboard', READ, getDashboardController);
router.get('/dashboard/overview', READ, getOverviewController);
router.get('/dashboard/export', READ, exportDashboardController);

export default router;
