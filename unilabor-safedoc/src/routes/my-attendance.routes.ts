import { Router } from 'express';
import * as self from '../controllers/attendance/clarifications.controller';
import { uploadIncidentFiles } from '../middlewares/attendance-upload.middleware';
import { requirePermission, verifyToken } from '../middlewares/auth.middleware';

/** Mi asistencia (colaborador): solo registros propios. Montado en /api/my/attendance. */
const router = Router();
router.use(verifyToken, requirePermission('ATTENDANCE.SELF.RECORDS'));

router.get('/', self.myMonth);
router.get('/pdf', self.myPdf);
router.get('/days/:date', self.myDay);
router.post('/clarifications', uploadIncidentFiles, self.requestClarification);
router.get('/clarifications/:id/file', self.myClarificationFile);

export default router;
