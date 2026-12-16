import { Router } from 'express';
import * as contingencies from '../../controllers/attendance/contingencies.controller';
import { uploadIncidentFiles } from '../../middlewares/attendance-upload.middleware';
import { requirePermission } from '../../middlewares/auth.middleware';

/** Registro alternativo ante fallas del reloj. Montado bajo /api/attendance (con verifyToken). */
const router = Router();

const AUTHORIZE = requirePermission('ATTENDANCE.INCIDENTS.AUTHORIZE');

router.get('/contingencies/roster', AUTHORIZE, contingencies.roster);
router.get('/contingencies/sheet.pdf', AUTHORIZE, contingencies.sheet);
router.post('/contingencies', AUTHORIZE, uploadIncidentFiles, contingencies.capture);
router.get('/contingencies/:id/file', requirePermission('ATTENDANCE.RECORDS.READ'), contingencies.file);

export default router;
