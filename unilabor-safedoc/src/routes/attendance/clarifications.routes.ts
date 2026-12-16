import { Router } from 'express';
import * as controller from '../../controllers/attendance/clarifications.controller';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { acceptClarificationSchema, rejectClarificationSchema } from '../../schemas/attendance/clarifications.schema';

/** Aclaraciones por responder (RH). Montado bajo /api/attendance (con verifyToken). */
const router = Router();
const READ = requirePermission('ATTENDANCE.RECORDS.READ');
const RESOLVE = requirePermission('ATTENDANCE.INCIDENTS.AUTHORIZE');

router.get('/clarifications', READ, controller.list);
router.get('/clarifications/pending-count', READ, controller.pendingCount);
router.get('/clarifications/:id', READ, controller.detail);
router.get('/clarifications/:id/file', READ, controller.file);
router.post('/clarifications/:id/accept', RESOLVE, validate(acceptClarificationSchema), controller.accept);
router.post('/clarifications/:id/reject', RESOLVE, validate(rejectClarificationSchema), controller.reject);

export default router;
