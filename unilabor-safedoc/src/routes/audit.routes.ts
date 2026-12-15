import { Router } from 'express';
import { getAuditActivityController, getAuditLogsController, getAuditPeopleController } from '../controllers/audit.controller';
import { requirePermission, verifyToken } from '../middlewares/auth.middleware';

const router = Router();

router.get('/logs', verifyToken, requirePermission('ADMIN.AUDIT.READ'), getAuditLogsController);
router.get('/activity', verifyToken, requirePermission('ADMIN.AUDIT.READ'), getAuditActivityController);
router.get('/people', verifyToken, requirePermission('ADMIN.AUDIT.READ'), getAuditPeopleController);

export default router;
