import { Router } from 'express';
import { createHolidayController, deleteHolidayController, listHolidaysController, updateHolidayController } from '../../controllers/attendance/holidays.controller';
import {
  createIncidentTypeController,
  listIncidentTypesController,
  updateIncidentTypeController,
} from '../../controllers/attendance/incident-types.controller';
import { getPrivacyNotice, publishPrivacyNotice, setPrivacyNoticeEnforcement, withdrawPrivacyNotice } from '../../controllers/attendance/privacy-notice.controller';
import {
  listSettingChangesController,
  listSettingsController,
  saveSettingController,
} from '../../controllers/attendance/settings.controller';
import {
  deleteVacationPolicyController,
  listVacationPolicyController,
  resetVacationPolicyController,
  saveVacationPolicyController,
} from '../../controllers/attendance/vacation-policy.controller';
import { deleteBiometricsController, listRetentionController } from '../../controllers/attendance/retention.controller';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { createHolidaySchema, updateHolidaySchema } from '../../schemas/attendance/holidays.schema';
import {
  createIncidentTypeSchema,
  updateIncidentTypeSchema,
} from '../../schemas/attendance/incident-types.schema';
import { noticeEnforcementSchema, publishNoticeSchema } from '../../schemas/attendance/privacy-notice.schema';
import { deleteBiometricsSchema } from '../../schemas/attendance/retention.schema';
import { saveSettingSchema } from '../../schemas/attendance/settings.schema';

/**
 * Parametros, festivos, tipos de incidencia, tabla de vacaciones, aviso de privacidad y conservacion.
 * Montadas bajo /api/attendance (con verifyToken).
 */
const router = Router();

const READ = requirePermission('ATTENDANCE.RECORDS.READ');
const MANAGE = requirePermission('ATTENDANCE.SETTINGS.MANAGE');

router.get('/settings', READ, listSettingsController);
router.get('/settings/changes', READ, listSettingChangesController);
router.put('/settings/:key', MANAGE, validate(saveSettingSchema), saveSettingController);

router.get('/holidays', READ, listHolidaysController);
router.post('/holidays', MANAGE, validate(createHolidaySchema), createHolidayController);
router.patch('/holidays/:id', MANAGE, validate(updateHolidaySchema), updateHolidayController);
router.delete('/holidays/:id', MANAGE, deleteHolidayController);

router.get('/incident-types', READ, listIncidentTypesController);
router.post('/incident-types', MANAGE, validate(createIncidentTypeSchema), createIncidentTypeController);
router.patch('/incident-types/:id', MANAGE, validate(updateIncidentTypeSchema), updateIncidentTypeController);

router.get('/vacation-policy', READ, listVacationPolicyController);
router.post('/vacation-policy/reset', MANAGE, resetVacationPolicyController);
router.put('/vacation-policy/:fromYear', MANAGE, saveVacationPolicyController);
router.delete('/vacation-policy/:fromYear', MANAGE, deleteVacationPolicyController);

router.get('/privacy-notice', MANAGE, getPrivacyNotice);
router.post('/privacy-notice', MANAGE, validate(publishNoticeSchema), publishPrivacyNotice);
router.put('/privacy-notice/enforcement', MANAGE, validate(noticeEnforcementSchema), setPrivacyNoticeEnforcement);
router.post('/privacy-notice/withdraw', MANAGE, withdrawPrivacyNotice);

router.get('/retention', MANAGE, listRetentionController);
router.post('/retention/:id/delete-biometrics', MANAGE, validate(deleteBiometricsSchema), deleteBiometricsController);

export default router;
