import {
  laborRecordFormatSchema,
  laborRecordListSchema,
  laborRecordScopeSchema,
  type LaborRecordScopeInput,
} from '../../schemas/attendance/labor-record.schema';
import { invalid } from '../../services/attendance/attendance-errors';
import { previewLaborRecord } from '../../services/attendance/labor-record/data.service';
import {
  assertRecordPeriod,
  emitLaborRecord,
  listLaborRecords,
  readLaborRecordFile,
  verifyLaborRecord,
  type EmitScope,
} from '../../services/attendance/labor-record/exports.service';
import { audit, handle, idParam, parseQuery, userIdOf } from './vacation-http';

/** Registro de jornada para la autoridad laboral. */

const toScope = (input: LaborRecordScopeInput): EmitScope => ({
  employerId: input.employer_id, from: input.from, to: input.to, branchId: input.branch_id, employeeId: input.employee_id,
});

export const preview = handle('No se pudo revisar el registro', async (req, res) => {
  const scope = toScope(parseQuery(laborRecordScopeSchema, req));
  await assertRecordPeriod(scope.from, scope.to);
  res.json(await previewLaborRecord(scope));
});

export const emit = handle('No se pudo generar el registro', async (req, res) => {
  const record = await emitLaborRecord(toScope(req.body as LaborRecordScopeInput), { id: userIdOf(req), ip: req.ip ?? null });
  res.status(201).json({ record });
});

export const list = handle('No se pudieron consultar los documentos', async (req, res) => {
  res.json(await listLaborRecords(parseQuery(laborRecordListSchema, req)));
});

const CONTENT_TYPE = { pdf: 'application/pdf', csv: 'text/csv; charset=utf-8', json: 'application/json; charset=utf-8' } as const;

export const download = handle('No se pudo descargar el documento', async (req, res) => {
  const id = idParam(req);
  const parsed = laborRecordFormatSchema.safeParse(req.params.format);
  const format = parsed.success ? parsed.data : invalid('Formato no válido.');
  const { folio, content } = await readLaborRecordFile(id, format);
  audit(req, 'attendance_labor_record_downloaded', { type: 'attendance_labor_record', id }, { folio, format });
  res.setHeader('Content-Type', CONTENT_TYPE[format]);
  res.setHeader('Content-Disposition', `attachment; filename="${folio}.${format}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(content);
});

export const verify = handle('No se pudo verificar el archivo', async (req, res) => {
  if (!req.file?.size) return invalid('Adjunta el archivo en el campo "file".');
  const result = await verifyLaborRecord(req.file.buffer);
  audit(req, 'attendance_labor_record_verified', { type: 'attendance_labor_record', id: result.record?.id ?? null }, {
    status: result.status, folio: result.record?.folio ?? null, file: req.file.originalname,
  });
  res.json(result);
});
