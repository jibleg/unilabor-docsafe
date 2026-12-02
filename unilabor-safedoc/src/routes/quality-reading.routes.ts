import { Router } from 'express';
import {
  assignReadersController,
  bulkExtendReadingDeadlineController,
  cancelReadingController,
  closePublicationController,
  extendReadingDeadlineController,
  getPublicationController,
  listAssignableAreasController,
  listAssignableUsersController,
  listRepublishCandidatesController,
  publishReadingController,
  republishController,
} from '../controllers/quality-reading.controller';
import {
  extendCollaboratorReadingsController,
  extendExpiredDocumentsController,
  getReadingBoardController,
  listCollaboratorReadingsController,
} from '../controllers/quality-reading-board.controller';
import {
  downloadSignedCopyController,
  getMyReadingController,
  listMyReadingsController,
  registerReadingProgressController,
  signReadingController,
  viewMyReadingSourceController,
} from '../controllers/quality-reading-self.controller';
import { requirePermission, verifyToken } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  assignReadersSchema,
  bulkExtendReadingDeadlineSchema,
  extendExpiredDocumentsSchema,
  extendReadingDeadlineSchema,
  publishReadingSchema,
  republishSchema,
  readingProgressSchema,
  signReadingSchema,
} from '../schemas/quality-reading.schema';

const router = Router();

// El permiso va POR RUTA, nunca en un `router.use` sin prefijo: este router
// comparte el montaje /api/quality con otros y un guard general aqui alcanzaria
// tambien a los routers montados despues.
router.use(verifyToken);

const manageReading = requirePermission('QUALITY.READING.MANAGE');

// --- Gestion de la sala de lectura ------------------------------------------
router.post(
  '/readings',
  manageReading,
  validate(publishReadingSchema),
  publishReadingController,
);

router.get('/readings/areas', manageReading, listAssignableAreasController);
router.get('/readings/assignable-users', manageReading, listAssignableUsersController);

// Antes de /readings/:id para no ser opacadas por el parametro.
router.get('/readings/board', manageReading, getReadingBoardController);
router.post(
  '/readings/board/documents/extend-expired',
  manageReading,
  validate(extendExpiredDocumentsSchema),
  extendExpiredDocumentsController,
);
router.get('/readings/board/users/:userId', manageReading, listCollaboratorReadingsController);
router.post(
  '/readings/board/users/:userId/extend',
  manageReading,
  validate(bulkExtendReadingDeadlineSchema),
  extendCollaboratorReadingsController,
);
router.get('/readings/republish-candidates', manageReading, listRepublishCandidatesController);

router.get('/readings/:id', manageReading, getPublicationController);

router.post(
  '/readings/:id/republish',
  manageReading,
  validate(republishSchema),
  republishController,
);

router.post(
  '/readings/:id/readers',
  manageReading,
  validate(assignReadersSchema),
  assignReadersController,
);

router.post('/readings/:id/close', manageReading, closePublicationController);

router.delete('/readings/:id/readers/:readingId', manageReading, cancelReadingController);

router.post(
  '/readings/:id/readers/extend',
  manageReading,
  validate(bulkExtendReadingDeadlineSchema),
  bulkExtendReadingDeadlineController,
);

router.post(
  '/readings/:id/readers/:readingId/extend',
  manageReading,
  validate(extendReadingDeadlineSchema),
  extendReadingDeadlineController,
);

// El gestor puede consultar la evidencia firmada de cualquier lector.
router.get(
  '/readings/:id/readers/:readingId/signed',
  manageReading,
  downloadSignedCopyController({ manage: true }),
);

// --- Sala de lectura del colaborador ----------------------------------------
const selfReading = requirePermission('QUALITY.SELF.READING');

router.get('/me/readings', selfReading, listMyReadingsController);
router.get('/me/readings/:id', selfReading, getMyReadingController);
router.get('/me/readings/:id/view', selfReading, viewMyReadingSourceController);
router.get('/me/readings/:id/signed', selfReading, downloadSignedCopyController());

router.post(
  '/me/readings/:id/progress',
  selfReading,
  validate(readingProgressSchema),
  registerReadingProgressController,
);

router.post(
  '/me/readings/:id/sign',
  selfReading,
  validate(signReadingSchema),
  signReadingController,
);

export default router;
