import { Router } from 'express';
import { requirePermission, verifyToken } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import * as self from '../controllers/attendance/vacation-self.controller';
import { grantConsentSchema, signNoticeSchema } from '../schemas/attendance/privacy-notice.schema';
import { draftSchema, submitSchema } from '../schemas/attendance/vacation-mgmt.schema';

/** Mis vacaciones (colaborador). Montado en /api/my/vacations. */
const router = Router();
router.use(verifyToken, requirePermission('ATTENDANCE.SELF.VACATIONS'));

router.get('/', self.overview);
router.get('/notices', self.notices);
router.post('/notices/read', self.readNotices);
router.post('/privacy-notice/sign', validate(signNoticeSchema), self.signPrivacyNotice);
router.get('/privacy-notice', self.signedPrivacyNotice);
router.post('/biometric-consent', validate(grantConsentSchema), self.grantBiometricConsent);
router.get('/calendar', self.calendar);
router.get('/certificate', self.certificate);
router.post('/preview', validate(draftSchema), self.preview);
router.post('/requests', validate(submitSchema), self.submit);
router.post('/requests/:id/cancel', self.cancel);
router.get('/requests/:id/pdf', self.requestPdf);

export default router;
