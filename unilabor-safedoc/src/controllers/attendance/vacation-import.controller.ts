import { invalid } from '../../services/attendance/attendance-errors';
import {
  applyVacationImport,
  buildVacationTemplate,
  listVacationImports,
  previewVacationImport,
  type VacationImportInput,
} from '../../services/attendance/vacation-mgmt/import.service';
import { vacationImportYearQuerySchema } from '../../schemas/attendance/vacation-mgmt.schema';
import { audit, handle, parseQuery, userIdOf } from './vacation-http';

/** Asistente de importacion del Excel de vacaciones (solo RH con control total). */

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const yearOf = (raw: unknown): number => {
  const year = Number(raw);
  if (!Number.isInteger(year) || year < 2025 || year > 2100) invalid('Indica el año de las vacaciones.');
  return year;
};

export const imports = handle('No se pudo cargar el historial de importaciones', async (req, res) => {
  const { year } = parseQuery(vacationImportYearQuerySchema, req);
  res.json(await listVacationImports(year ?? null));
});

export const template = handle('No se pudo generar la plantilla', async (req, res) => {
  const { buffer, fileName } = await buildVacationTemplate(yearOf(req.query.year));
  res.setHeader('Content-Type', XLSX_TYPE);
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.send(buffer);
});

export const preview = handle('No se pudo revisar el archivo', async (req, res) => {
  const file = req.file;
  if (!file || file.size === 0) invalid('Carga el libro de Excel (.xlsx) de vacaciones.');
  if (!/\.xlsx$/i.test(file!.originalname)) invalid('El archivo debe ser un libro de Excel (.xlsx).');
  const body = req.body as { year?: string };
  // multer entrega el nombre en latin1: se convierte a UTF-8 para conservar acentos.
  const fileName = Buffer.from(file!.originalname, 'latin1').toString('utf8');
  res.json(await previewVacationImport(file!.buffer, fileName, yearOf(body.year)));
});

export const apply = handle('No se pudo importar', async (req, res) => {
  const input = req.body as VacationImportInput;
  const result = await applyVacationImport(input, userIdOf(req));
  audit(req, 'attendance_vacation_import_applied', { type: 'attendance_vacation_import', id: result.import_id }, {
    year: result.year,
    file_name: input.file_name,
    imported: result.imported,
    total_h1: result.total_h1,
    total_h2: result.total_h2,
    special: result.special,
    excluded: result.excluded,
    calculated: result.calculated,
  });
  res.status(201).json(result);
});
