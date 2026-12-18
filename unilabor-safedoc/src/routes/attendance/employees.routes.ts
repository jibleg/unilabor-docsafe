import { Router } from 'express';
import {
  employeesSummaryController,
  getEmployeeController,
  getFacePhotoController,
  listBranchesController,
  listEmployeesController,
  nextEmployeeNumberController,
  sendFacePhotoController,
  updateEmployeeController,
  uploadFacePhotoController,
} from '../../controllers/attendance/employees.controller';
import * as employers from '../../controllers/attendance/employers.controller';
import { withdrawBiometricConsent } from '../../controllers/attendance/privacy-notice.controller';
import { requirePermission } from '../../middlewares/auth.middleware';
import { uploadFacePhoto } from '../../middlewares/attendance-upload.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { curpBatchSchema } from '../../schemas/attendance/curp-batch.schema';
import { assignEmployerSchema, employerSchema } from '../../schemas/attendance/employers.schema';
import { updateEmployeeProfileSchema } from '../../schemas/attendance/employees.schema';
import { withdrawConsentSchema } from '../../schemas/attendance/privacy-notice.schema';

/** Sucursales y colaboradores del control de asistencia. Montadas bajo /api/attendance. */
const router = Router();

const READ = requirePermission('ATTENDANCE.RECORDS.READ');
const WRITE = requirePermission('ATTENDANCE.SCHEDULES.WRITE');
const IDENTITY = requirePermission('ATTENDANCE.IDENTITY.MANAGE');

router.get('/branches', READ, listBranchesController);
router.get('/employees', READ, listEmployeesController);
// summary ANTES de :id para que no lo capture el parametro
router.get('/employees/summary', READ, employeesSummaryController);
// CURP en lote desde el expediente: exige ademas poder consultar los expedientes de RH.
router.get('/employees/curp-candidates', IDENTITY, requirePermission('RH.EMPLOYEE_DOCS.READ'), employers.curpCandidates);
router.post('/employees/curp-batch', IDENTITY, requirePermission('RH.EMPLOYEE_DOCS.READ'), validate(curpBatchSchema), employers.curpBatch);
router.get('/employees/:id', READ, getEmployeeController);
// Propone el siguiente numero de la sucursal; se asigna hasta guardar la ficha.
router.get('/employees/:id/next-number', WRITE, nextEmployeeNumberController);
router.patch('/employees/:id', WRITE, validate(updateEmployeeProfileSchema), updateEmployeeController);
router.get('/employees/:id/curp', IDENTITY, employers.curp);
// Checadas que llegaron antes de asignarle su numero.
router.post('/employees/:id/link-punches', WRITE, employers.linkPunches);

router.get('/employers', READ, employers.list);
router.post('/employers', requirePermission('ATTENDANCE.SETTINGS.MANAGE'), validate(employerSchema), employers.create);
router.post('/employers/assign', WRITE, validate(assignEmployerSchema), employers.assign);
router.put('/employers/:id', requirePermission('ATTENDANCE.SETTINGS.MANAGE'), validate(employerSchema), employers.update);
// Fotografia de rostro: se recorta en el navegador y se envia como JPEG; al reloj viaja por el agente.
router.get('/employees/:id/face-photo', READ, getFacePhotoController);
router.post('/employees/:id/face-photo', WRITE, uploadFacePhoto, uploadFacePhotoController);
router.post('/employees/:id/face-photo/send', WRITE, sendFacePhotoController);
// Retiro del consentimiento: elimina su foto de rostro y lo quita de los relojes.
router.post('/employees/:id/withdraw-consent', requirePermission('ATTENDANCE.SETTINGS.MANAGE'), validate(withdrawConsentSchema), withdrawBiometricConsent);

export default router;
