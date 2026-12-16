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

// Cada opcion del sidebar tiene su permiso de consulta.
const DASHBOARD_VIEW = 'ANALYTICAL.DASHBOARD.READ';
const CAPTURE_VIEW = 'ANALYTICAL.RESULTS.CAPTURE';
const RESULTS_VIEW = 'ANALYTICAL.RECORDS.READ';
const FOLLOWUPS_VIEW = 'ANALYTICAL.FOLLOWUPS.READ';
const CLOSURES_VIEW = 'ANALYTICAL.CLOSURE.READ';
const BRANCHES_VIEW = 'ANALYTICAL.BRANCHES.READ';
const ANALYTES_VIEW = 'ANALYTICAL.ANALYTES.READ';
const ANALYSTS_VIEW = 'ANALYTICAL.ANALYSTS.MANAGE';
const WINDOWS_VIEW = 'ANALYTICAL.CAPTURE.READ';

// Catalogos que usan todas las pantallas: basta con poder ver una.
const CATALOG = requirePermission([
  DASHBOARD_VIEW,
  CAPTURE_VIEW,
  RESULTS_VIEW,
  FOLLOWUPS_VIEW,
  CLOSURES_VIEW,
  BRANCHES_VIEW,
  ANALYTES_VIEW,
  ANALYSTS_VIEW,
  WINDOWS_VIEW,
]);
const DASHBOARD = requirePermission(DASHBOARD_VIEW);
const CLOSURES = requirePermission(CLOSURES_VIEW);
const ANALYSTS = requirePermission(ANALYSTS_VIEW);
// El tablero y los resultados abren el mes y sus seguimientos sin salir de la pantalla.
const MONTH = requirePermission([RESULTS_VIEW, DASHBOARD_VIEW]);
const FOLLOWUP = requirePermission([FOLLOWUPS_VIEW, RESULTS_VIEW, DASHBOARD_VIEW]);
const MANAGE = requirePermission('ANALYTICAL.CATALOG.MANAGE');
const CAPTURE = requirePermission(CAPTURE_VIEW);
const UNLOCK = requirePermission('ANALYTICAL.CAPTURE.UNLOCK');

router.get('/catalogs', CATALOG, listCatalogsController);
router.post('/areas', MANAGE, validate(createSimpleCatalogSchema), createAreaController);
router.patch('/areas/:id', MANAGE, validate(updateSimpleCatalogSchema), updateAreaController);
router.delete('/areas/:id', MANAGE, deleteAreaController);
router.post('/sources', MANAGE, validate(createSimpleCatalogSchema), createSourceController);
router.patch('/sources/:id', MANAGE, validate(updateSimpleCatalogSchema), updateSourceController);
router.get('/assets', MANAGE, listAssetsController);

router.get('/analytes', CATALOG, listAnalytesController);
router.post('/analytes', MANAGE, validate(createAnalyteSchema), createAnalyteController);
router.patch('/analytes/:id', MANAGE, validate(updateAnalyteSchema), updateAnalyteController);

router.get('/branch-analytes', CATALOG, listBranchAnalytesController);
router.post('/branch-analytes', MANAGE, validate(createBranchAnalytesSchema), createBranchAnalytesController);
router.patch('/branch-analytes/:id', MANAGE, validate(updateBranchAnalyteSchema), updateBranchAnalyteController);
router.get('/branch-analytes/:id/limits', CATALOG, listLimitsController);
router.post('/branch-analytes/:id/limits', MANAGE, validate(createLimitSchema), createLimitController);
router.patch('/limits/:id', MANAGE, validate(updateLimitSchema), updateLimitController);
router.put(
  '/branch-analytes/:id/analysts',
  MANAGE,
  validate(setBranchAnalyteAnalystsSchema),
  setBranchAnalyteAnalystsController,
);

// Tambien la usa «Por sucursal» para asignar quimicos a un analito.
router.get('/analysts', requirePermission([ANALYSTS_VIEW, 'ANALYTICAL.CATALOG.MANAGE']), listAnalystCandidatesController);
router.get('/analysts/:userId/assignments', ANALYSTS, listAnalystAssignmentsController);
router.put(
  '/analysts/:userId/assignments',
  ANALYSTS,
  validate(setAnalystAssignmentsSchema),
  setAnalystAssignmentsController,
);

// Reglas de control (tabla sigma -> Westgard del ANA-PRC-003, versionada) ----
router.get('/westgard-policies', CATALOG, listWestgardPoliciesController);
router.post('/westgard-policies', MANAGE, validate(createWestgardPolicySchema), createWestgardPolicyController);
router.patch('/westgard-policies/:id', MANAGE, validate(updateWestgardPolicySchema), updateWestgardPolicyController);

// Periodo de captura por analito-sucursal y aperturas extraordinarias ---------
router.get('/capture-windows', requirePermission(WINDOWS_VIEW), listCaptureWindowsController);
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
  requirePermission([RESULTS_VIEW, DASHBOARD_VIEW, CAPTURE_VIEW]),
  getCaptureHistoryController,
);
router.get('/results', MONTH, getMonthResultsController);

// Seguimiento de alertas (etapa 4). El permiso fino (quimico asignado / revisor)
// lo valida el servicio sobre cada seguimiento.
router.get('/trend-settings', CATALOG, getTrendSettingsController);
router.put('/trend-settings', MANAGE, updateTrendSettingsController);
router.get('/followups', requirePermission(FOLLOWUPS_VIEW), listFollowupsController);
router.get('/followups/:id', FOLLOWUP, getFollowupController);
router.patch('/followups/:id', FOLLOWUP, updateFollowupController);
router.post('/followups/:id/submit', FOLLOWUP, submitFollowupController);
router.post('/followups/:id/return', FOLLOWUP, returnFollowupController);
router.post('/followups/:id/close', FOLLOWUP, closeFollowupController);
router.post('/followups/:id/actions', FOLLOWUP, addActionController);
router.patch('/followups/:id/actions/:childId', FOLLOWUP, updateActionController);
router.post('/followups/:id/attachments', FOLLOWUP, uploadAnalyticalEvidence.single('file'), addAttachmentController);
router.get('/followups/:id/attachments/:childId', FOLLOWUP, viewAttachmentController);
router.post('/followups/:id/attachments/:childId/void', FOLLOWUP, voidAttachmentController);

// Cierre mensual del ANA-REG-053 (etapa 5). El permiso de cada firma lo valida el servicio.
router.get('/closures', CLOSURES, listClosuresController);
router.get('/closures/preview', CLOSURES, previewClosurePdfController);
router.post('/closures/sign', CLOSURES, signClosureController);
router.post('/closures/:id/reopen', CLOSURES, reopenClosureController);
router.get('/closures/:id/pdf', CLOSURES, getClosurePdfController);

// Tablero anual por sede (etapa 6).
router.get('/dashboard', DASHBOARD, getDashboardController);
router.get('/dashboard/overview', DASHBOARD, getOverviewController);
router.get('/dashboard/export', DASHBOARD, exportDashboardController);

export default router;
