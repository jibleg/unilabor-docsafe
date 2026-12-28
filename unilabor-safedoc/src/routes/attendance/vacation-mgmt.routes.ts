import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as board from '../../controllers/attendance/vacation-board.controller';
import * as setup from '../../controllers/attendance/vacation-setup.controller';
import * as importer from '../../controllers/attendance/vacation-import.controller';
import { uploadImportWorkbook } from '../../middlewares/attendance-upload.middleware';
import {
  accountingSchema,
  accountingSendSchema,
  allotmentAdjustSchema,
  allotmentTransferSchema,
  authoritySchema,
  calendarDaySchema,
  calendarDaysDeductionSchema,
  calendarDaysRetireSchema,
  createSemesterSchema,
  documentSchema,
  positionQuotaSchema,
  primaryPositionSchema,
  previewOnBehalfSchema,
  privilegeSchema,
  reasonSchema,
  resolveSchema,
  submitOnBehalfSchema,
  vacationImportApplySchema,
  windowSchema,
  yearCalculateSchema,
} from '../../schemas/attendance/vacation-mgmt.schema';

/**
 * Tablero de vacaciones de RH. Montado bajo /api/attendance/vacation-mgmt.
 * Consulta: ATTENDANCE.VACATIONS.READ o .MANAGE. Toda accion: ATTENDANCE.VACATIONS.MANAGE.
 */
const router = Router();
const read = requirePermission(['ATTENDANCE.VACATIONS.READ', 'ATTENDANCE.VACATIONS.MANAGE']);
const manage = requirePermission('ATTENDANCE.VACATIONS.MANAGE');
const base = '/vacation-mgmt';

router.get(`${base}/summary`, read, board.summary);
router.get(`${base}/employees`, read, board.employees);
router.get(`${base}/day-cards`, read, board.dayCards);
router.get(`${base}/employees/:employeeId`, read, board.employeeFile);
router.get(`${base}/employees/:employeeId/certificate`, read, board.certificate);
router.get(`${base}/calendar`, read, board.calendar);
router.get(`${base}/requests`, read, board.requests);
router.get(`${base}/requests/:id`, read, board.requestDetail);
router.get(`${base}/requests/:id/pdf`, read, board.requestPdf);
router.post(`${base}/requests/:id/resolve`, manage, validate(resolveSchema), board.resolve);
router.post(`${base}/preview`, manage, validate(previewOnBehalfSchema), board.preview);
router.post(`${base}/requests`, manage, validate(submitOnBehalfSchema), board.submitOnBehalf);
router.post(`${base}/authority`, manage, validate(authoritySchema), board.authority);

router.get(`${base}/semesters`, read, setup.semesters);
router.post(`${base}/semesters`, manage, validate(createSemesterSchema), setup.createSemesterHandler);
router.put(`${base}/semesters/:id/window`, manage, validate(windowSchema), setup.updateWindow);
router.post(`${base}/semesters/:id/open`, manage, setup.openWindowHandler);
router.post(`${base}/semesters/:id/close`, manage, setup.closeWindowHandler);
router.post(`${base}/semesters/:id/remind`, manage, setup.remind);
router.get(`${base}/semesters/:id/unscheduled`, read, setup.unscheduled);
router.post(`${base}/years/calculate`, manage, validate(yearCalculateSchema), setup.calculateYearHandler);
router.post(`${base}/semesters/:id/collective`, manage, setup.applyCollective);
router.get(`${base}/semesters/:id/documents`, read, setup.documents);
router.get(`${base}/semesters/:id/documents/preview`, read, setup.documentPreviewPdf);
router.post(`${base}/semesters/:id/documents`, manage, validate(documentSchema), setup.createDocumentHandler);
router.post(`${base}/allotments/:id/adjust`, manage, validate(allotmentAdjustSchema), setup.adjustAllotmentHandler);
router.post(`${base}/allotment-transfers`, manage, validate(allotmentTransferSchema), setup.createTransferHandler);
router.post(`${base}/allotment-transfers/:id/cancel`, manage, validate(reasonSchema), setup.cancelTransferHandler);

// Importacion del Excel de vacaciones (asistente): plantilla, vista previa, importar e historial.
router.get(`${base}/imports`, manage, importer.imports);
router.get(`${base}/imports/template`, manage, importer.template);
router.post(`${base}/imports/preview`, manage, uploadImportWorkbook, importer.preview);
router.post(`${base}/imports`, manage, validate(vacationImportApplySchema), importer.apply);

router.get(`${base}/documents/:id/pdf`, read, setup.documentPdf);
router.post(`${base}/documents/:id/cancel`, manage, validate(reasonSchema), setup.cancelDocumentHandler);

router.get(`${base}/calendar-days`, read, setup.calendarDays);
router.post(`${base}/calendar-days`, manage, validate(calendarDaySchema), setup.createCalendarDaysHandler);
router.post(`${base}/calendar-days/retire`, manage, validate(calendarDaysRetireSchema), setup.deactivateCalendarDaysHandler);
router.post(`${base}/calendar-days/deduction`, manage, validate(calendarDaysDeductionSchema), setup.setCollectiveDeductionHandler);
router.post(`${base}/calendar-days/:id/retire`, manage, setup.deactivateCalendarDayHandler);
router.get(`${base}/position-keys`, read, setup.positionKeys);

router.get(`${base}/privileges`, read, setup.privileges);
router.post(`${base}/privileges`, manage, validate(privilegeSchema), setup.grantPrivilegeHandler);
router.post(`${base}/privileges/:id/revoke`, manage, validate(reasonSchema), setup.revokePrivilegeHandler);
router.get(`${base}/position-quotas`, read, setup.positionQuotas);
router.put(`${base}/position-quotas`, manage, validate(positionQuotaSchema), setup.upsertPositionQuotaHandler);
router.put(`${base}/employees/:id/primary-position`, manage, validate(primaryPositionSchema), setup.setPrimaryPositionHandler);

router.get(`${base}/accounting`, read, setup.accountingReports);
router.post(`${base}/accounting`, manage, validate(accountingSchema), setup.generateAccounting);
router.get(`${base}/accounting/:id/excel`, read, setup.accountingExcel);
router.post(`${base}/accounting/:id/send`, manage, validate(accountingSendSchema), setup.sendAccounting);

export default router;
