import { Router } from 'express';
import {
  authorizeOvertimeController,
  dayVersionsController,
  listDaysController,
  recalculateDaysController,
  weeklyLimitController,
} from '../../controllers/attendance/days.controller';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { authorizeOvertimeSchema, recalculateBodySchema } from '../../schemas/attendance/days.schema';

/** Resultados diarios de asistencia. Montado bajo /api/attendance (con verifyToken). */
const router = Router();

router.get('/days', requirePermission('ATTENDANCE.RECORDS.READ'), listDaysController);
router.get('/days/weekly-limit', requirePermission('ATTENDANCE.RECORDS.READ'), weeklyLimitController);
router.get('/days/:employeeId/:date/versions', requirePermission('ATTENDANCE.RECORDS.READ'), dayVersionsController);
router.post(
  '/days/:employeeId/:date/authorize-overtime',
  requirePermission('ATTENDANCE.INCIDENTS.AUTHORIZE'),
  validate(authorizeOvertimeSchema),
  authorizeOvertimeController,
);
router.post(
  '/days/recalculate',
  requirePermission('ATTENDANCE.INCIDENTS.AUTHORIZE'),
  validate(recalculateBodySchema),
  recalculateDaysController,
);

export default router;
