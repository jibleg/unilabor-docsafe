import { Router } from 'express';
import * as controller from '../../controllers/attendance/labor-record.controller';
import { uploadLaborRecordFile } from '../../middlewares/attendance-upload.middleware';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { laborRecordScopeSchema } from '../../schemas/attendance/labor-record.schema';

/** Registro de jornada para la autoridad. Montado bajo /api/attendance (con verifyToken). */
const router = Router();
const EXPORT = requirePermission('ATTENDANCE.LABOR_RECORD.EXPORT');

router.get('/labor-record/preview', EXPORT, controller.preview);
router.get('/labor-record/exports', EXPORT, controller.list);
router.post('/labor-record/exports', EXPORT, validate(laborRecordScopeSchema), controller.emit);
router.get('/labor-record/exports/:id/:format', EXPORT, controller.download);
router.post('/labor-record/verify', EXPORT, uploadLaborRecordFile, controller.verify);

export default router;
