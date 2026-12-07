import ExcelJS from 'exceljs';
import pool from '../../../config/db';
import { withTransaction } from '../../../utils/transaction';
import { conflict, invalid } from '../attendance-errors';
import { analyzeVacationSheet, findHeader, flagHolyWeekDifferences, type ImportAnalysis, type ImportEmployeeRef, type RawCell } from '../engine/vacation-import';
import { fixedHalfKey, loadCollectiveCounts } from './collective-days.service';
import { assertYearAllowed, calculateYearVacationsTx } from './semesters.service';
import { renderVacationTemplate, type VacationTemplateEmployee } from './vacation-template';

/**
 * Importacion del Excel de vacaciones desde el asistente de RH: vista previa
 * con observaciones (sin tocar nada), importacion en una sola transaccion
 * (fija el libre de cada semestre: fixed_free_days) e historial. Si el año aun
 * no tiene cupos, la importacion corre antes «Calcular vacaciones».
 */

const MAX_ROWS = 600;
const MAX_COLUMNS = 30;

// -----------------------------------------------------------------------------
// Lectura del libro
// -----------------------------------------------------------------------------

const toRawCell = (value: ExcelJS.CellValue): RawCell => {
  if (value === null || value === undefined) return { kind: 'empty' };
  if (value instanceof Date) return { kind: 'date', value: value.toISOString().slice(0, 10) };
  if (typeof value === 'number') return { kind: 'number', value };
  if (typeof value === 'boolean') return { kind: 'text', value: value ? 'VERDADERO' : 'FALSO' };
  if (typeof value === 'string') return value.trim() ? { kind: 'text', value: value.trim() } : { kind: 'empty' };
  if ('formula' in value || 'sharedFormula' in value) {
    const result = (value as { result?: ExcelJS.CellValue }).result;
    return result === undefined ? { kind: 'text', value: 'fórmula sin resultado' } : toRawCell(result);
  }
  if ('richText' in value) return toRawCell(value.richText.map((part) => part.text).join(''));
  if ('hyperlink' in value) return toRawCell((value as { text?: ExcelJS.CellValue }).text ?? value.hyperlink);
  if ('error' in value) return { kind: 'text', value: String(value.error) };
  return { kind: 'empty' };
};

const sheetMatrix = (sheet: ExcelJS.Worksheet): RawCell[][] => {
  const matrix: RawCell[][] = [];
  const rows = Math.min(sheet.rowCount, MAX_ROWS + 15);
  const columns = Math.min(sheet.columnCount, MAX_COLUMNS);
  for (let r = 1; r <= rows; r += 1) {
    const row = sheet.getRow(r);
    const cells: RawCell[] = [];
    for (let c = 1; c <= columns; c += 1) cells.push(toRawCell(row.getCell(c).value));
    matrix.push(cells);
  }
  return matrix;
};

/** Primera hoja que tenga la columna «Correo» en sus primeras filas. */
const readWorkbook = async (buffer: Buffer): Promise<{ sheet: string; matrix: RawCell[][] }> => {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    return invalid('No se pudo leer el archivo: guárdalo como libro de Excel (.xlsx) y vuelve a cargarlo.');
  }
  for (const sheet of workbook.worksheets) {
    const matrix = sheetMatrix(sheet);
    if (findHeader(matrix)) return { sheet: sheet.name, matrix };
  }
  return invalid('No encontré la columna «Correo» en ninguna hoja. Usa la plantilla de vacaciones.');
};

const loadEmployees = async (): Promise<ImportEmployeeRef[]> => {
  const { rows } = await pool.query<{
    id: string; full_name: string; account_email: string | null; employee_email: string | null; hire_date: string | null; is_active: boolean;
  }>(
    `SELECT e.id::text, e.full_name, lower(trim(u.email)) AS account_email, lower(trim(e.email)) AS employee_email,
            e.hire_date::text AS hire_date, e.is_active
       FROM public.employees e LEFT JOIN public.users u ON u.id = e.user_id`,
  );
  return rows.map((row) => ({ ...row, id: Number(row.id) }));
};

// -----------------------------------------------------------------------------
// Vista previa
// -----------------------------------------------------------------------------

export interface ImportYearContext {
  semesters: Array<{ half: 1 | 2; exists: boolean; window_status: string | null; calculated: boolean }>;
  /** Colaboradores que ya tienen libre fijado en el año (una importacion anterior): se reemplaza. */
  already_fixed: number;
  last_import: VacationImportItem | null;
}

export interface VacationImportPreview extends ImportAnalysis {
  year: number;
  file_name: string;
  sheet_name: string;
  context: ImportYearContext;
}

const loadYearContext = async (year: number): Promise<ImportYearContext> => {
  const { rows } = await pool.query<{ half: 1 | 2; window_status: string; calculated: boolean; fixed: string }>(
    `SELECT s.half, s.window_status,
            EXISTS (SELECT 1 FROM attendance.vacation_allotments a WHERE a.semester_id = s.id) AS calculated,
            (SELECT COUNT(*) FROM attendance.vacation_allotments a WHERE a.semester_id = s.id AND a.fixed_free_days IS NOT NULL)::text AS fixed
       FROM attendance.vacation_semesters s WHERE s.year = $1`,
    [year],
  );
  const semesters = ([1, 2] as const).map((half) => {
    const row = rows.find((item) => item.half === half);
    return { half, exists: Boolean(row), window_status: row?.window_status ?? null, calculated: row?.calculated ?? false };
  });
  const [last] = await listVacationImports(year, 1);
  return { semesters, already_fixed: Math.max(0, ...rows.map((row) => Number(row.fixed))), last_import: last ?? null };
};

export const previewVacationImport = async (buffer: Buffer, fileName: string, year: number): Promise<VacationImportPreview> => {
  await assertYearAllowed(year);
  const { sheet, matrix } = await readWorkbook(buffer);
  const analysis = analyzeVacationSheet(matrix, await loadEmployees());
  if (analysis.rows.length > MAX_ROWS) invalid(`El archivo trae ${analysis.rows.length} filas; el máximo es ${MAX_ROWS}.`);
  const ids = analysis.rows.map((row) => row.employee?.id).filter((id): id is number => id !== undefined);
  if (ids.length > 0) {
    // Como quedara tras importar: el semestre con libre > 0 en el Excel queda fijado por RH.
    const assumeFixed = new Set<string>();
    for (const row of analysis.rows) {
      if (!row.employee) continue;
      if ((row.values.h1 ?? 0) > 0) assumeFixed.add(fixedHalfKey(row.employee.id, year, 1));
      if ((row.values.h2 ?? 0) > 0) assumeFixed.add(fixedHalfKey(row.employee.id, year, 2));
    }
    const counts = await loadCollectiveCounts({ start: `${year}-01-01`, end: `${year}-12-31` }, ids, pool, assumeFixed);
    flagHolyWeekDifferences(analysis.rows, new Map([...counts].map(([id, count]) => [id, count.deducted])));
  }
  return { ...analysis, year, file_name: fileName, sheet_name: sheet, context: await loadYearContext(year) };
};

// -----------------------------------------------------------------------------
// Importacion
// -----------------------------------------------------------------------------

export interface VacationImportInput {
  year: number;
  file_name: string;
  rows: Array<{ employee_id: number; row_number: number; free_h1: number; free_h2: number; special_reason?: string | null | undefined }>;
  excluded: Array<{ row_number: number; name: string; email: string; reason: string }>;
}

export interface VacationImportResult {
  import_id: number;
  year: number;
  imported: number;
  total_h1: number;
  total_h2: number;
  special: number;
  excluded: number;
  /** El año no tenia cupos: se corrio «Calcular vacaciones» antes de importar. */
  calculated: boolean;
  can_request: { h1: number; h2: number };
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

export const applyVacationImport = async (input: VacationImportInput, userId: string): Promise<VacationImportResult> => {
  await assertYearAllowed(input.year);
  const ids = input.rows.map((row) => row.employee_id);
  if (new Set(ids).size !== ids.length) invalid('Hay colaboradores repetidos en la importación.');
  return withTransaction(async (client) => {
    const active = await client.query<{ id: string }>('SELECT id::text FROM public.employees WHERE is_active AND id = ANY($1::bigint[])', [ids]);
    if (active.rows.length !== ids.length) {
      const found = new Set(active.rows.map((row) => Number(row.id)));
      const rows = input.rows.filter((row) => !found.has(row.employee_id)).map((row) => row.row_number);
      conflict(`Algunos colaboradores ya no están activos (filas ${rows.join(', ')}). Vuelve a cargar el archivo.`);
    }

    // Sin semestres o sin cupos para alguien: primero «Calcular vacaciones» del año.
    const missing = await client.query<{ missing: string }>(
      `SELECT (2 * cardinality($2::bigint[]) - COUNT(a.id))::text AS missing
         FROM attendance.vacation_semesters s
         JOIN attendance.vacation_allotments a ON a.semester_id = s.id AND a.employee_id = ANY($2::bigint[])
        WHERE s.year = $1`,
      [input.year, ids],
    );
    const calculated = Number(missing.rows[0]?.missing ?? 1) > 0;
    if (calculated) await calculateYearVacationsTx(input.year, client);

    const totalH1 = round1(input.rows.reduce((sum, row) => sum + row.free_h1, 0));
    const totalH2 = round1(input.rows.reduce((sum, row) => sum + row.free_h2, 0));
    const special = input.rows.filter((row) => row.special_reason);
    const created = await client.query<{ id: string; created_at: Date }>(
      `INSERT INTO attendance.vacation_imports (year, file_name, imported_rows, total_h1, total_h2, details, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7) RETURNING id::text, created_at`,
      [
        input.year,
        input.file_name,
        input.rows.length,
        totalH1,
        totalH2,
        JSON.stringify({
          special: special.map((row) => ({ employee_id: row.employee_id, row_number: row.row_number, free_h1: row.free_h1, free_h2: row.free_h2, reason: row.special_reason })),
          excluded: input.excluded,
          calculated,
        }),
        userId,
      ],
    );
    const importId = Number(created.rows[0]!.id);
    const stamp = created.rows[0]!.created_at.toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City' });
    const reasons = input.rows.map(
      (row) => `Importado de «${input.file_name}» (#${importId}, ${stamp})${row.special_reason ? ` · Criterio especial: ${row.special_reason}` : ''}`,
    );
    const updated = await client.query(
      `UPDATE attendance.vacation_allotments a
          SET fixed_free_days = CASE s.half WHEN 1 THEN v.h1 ELSE v.h2 END,
              eligible        = CASE s.half WHEN 1 THEN v.h1 ELSE v.h2 END > 0,
              fixed_reason    = v.reason,
              fixed_at        = NOW(),
              fixed_by_user_id = $2,
              fixed_import_id = $3,
              updated_at      = NOW()
         FROM attendance.vacation_semesters s,
              unnest($4::bigint[], $5::numeric[], $6::numeric[], $7::text[]) AS v(employee_id, h1, h2, reason)
        WHERE s.id = a.semester_id AND s.year = $1 AND a.employee_id = v.employee_id`,
      [input.year, userId, importId, ids, input.rows.map((row) => row.free_h1), input.rows.map((row) => row.free_h2), reasons],
    );
    if (updated.rowCount !== ids.length * 2) conflict('No se pudieron fijar todos los cupos del año; no se importó nada.');

    return {
      import_id: importId,
      year: input.year,
      imported: ids.length,
      total_h1: totalH1,
      total_h2: totalH2,
      special: special.length,
      excluded: input.excluded.length,
      calculated,
      can_request: { h1: input.rows.filter((row) => row.free_h1 > 0).length, h2: input.rows.filter((row) => row.free_h2 > 0).length },
    };
  });
};

// -----------------------------------------------------------------------------
// Historial
// -----------------------------------------------------------------------------

export interface VacationImportItem {
  id: number;
  year: number;
  file_name: string;
  imported_rows: number;
  total_h1: number;
  total_h2: number;
  special: number;
  excluded: number;
  created_by_name: string | null;
  created_at: string;
}

export const listVacationImports = async (year: number | null, limit = 10): Promise<VacationImportItem[]> => {
  const { rows } = await pool.query<{
    id: string; year: number; file_name: string; imported_rows: number; total_h1: number; total_h2: number;
    special: number; excluded: number; created_by_name: string | null; created_at: Date;
  }>(
    `SELECT i.id::text, i.year, i.file_name, i.imported_rows, i.total_h1::float8, i.total_h2::float8,
            COALESCE(jsonb_array_length(i.details->'special'), 0) AS special,
            COALESCE(jsonb_array_length(i.details->'excluded'), 0) AS excluded,
            u.full_name AS created_by_name, i.created_at
       FROM attendance.vacation_imports i LEFT JOIN public.users u ON u.id = i.created_by_user_id
      WHERE ($1::int IS NULL OR i.year = $1)
      ORDER BY i.created_at DESC LIMIT $2`,
    [year, limit],
  );
  return rows.map((row) => ({ ...row, id: Number(row.id), created_at: row.created_at.toISOString() }));
};

// -----------------------------------------------------------------------------
// Plantilla
// -----------------------------------------------------------------------------

/** Plantilla con los colaboradores activos (nombre, correo, ingreso) y las columnas de dias vacias. */
export const buildVacationTemplate = async (year: number): Promise<{ buffer: Buffer; fileName: string }> => {
  const { rows } = await pool.query<VacationTemplateEmployee>(
    `SELECT e.full_name, COALESCE(u.email, e.email) AS email, e.hire_date
       FROM public.employees e LEFT JOIN public.users u ON u.id = e.user_id
      WHERE e.is_active ORDER BY e.full_name`,
  );
  const buffer = await renderVacationTemplate(year, rows);
  return { buffer, fileName: `Vacaciones-UNILABOR-${year}-Plantilla.xlsx` };
};
