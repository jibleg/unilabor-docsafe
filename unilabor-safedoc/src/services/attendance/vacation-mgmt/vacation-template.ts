import ExcelJS from 'exceljs';

/**
 * Plantilla de vacaciones (Excel) del asistente de importacion. Solo arma el
 * libro: los colaboradores los consulta import.service. Los encabezados y su
 * orden son los que lee analyzeVacationSheet (findHeader): no cambiarlos.
 */

export const VACATION_TEMPLATE_SHEET = 'COLABORADORES UNILABOR';

export interface VacationTemplateEmployee {
  full_name: string;
  email: string | null;
  hire_date: Date | null;
}

const HEADERS = ['COLABORADOR', 'CORREO', 'FECHA DE INGRESO', 'TOTAL DÍAS VACACIONES', 'SEMANA SANTA', 'ENE-JUN', 'JUL-DIC'] as const;
const WIDTHS = [44, 42, 20, 26, 18, 16, 16];
const FIRST_NUMERIC_COLUMN = 4;
/** Filas vacias ya formateadas al final (si quedan en blanco, el importador las ignora). */
const SPARE_ROWS = 15;
const ROW_HEIGHT = 30;
const TITLE_HEIGHT = 36;

// Colores del modulo Asistencias (rosa) y neutros suaves.
const BRAND = 'FFBE185D';
const BRAND_SOFT = 'FFFDF2F8';
const BORDER = 'FFE5E7EB';
const TEXT = 'FF1F2937';
const MUTED = 'FF6B7280';
const WHITE = 'FFFFFFFF';
const FONT = 'Calibri';

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: BORDER } },
  left: { style: 'thin', color: { argb: BORDER } },
  bottom: { style: 'thin', color: { argb: BORDER } },
  right: { style: 'thin', color: { argb: BORDER } },
};

const solid = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

const styleTitle = (cell: ExcelJS.Cell): void => {
  cell.font = { name: FONT, bold: true, size: 15, color: { argb: BRAND } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
};

const styleHeader = (row: ExcelJS.Row): void => {
  row.height = ROW_HEIGHT;
  row.eachCell((cell) => {
    cell.font = { name: FONT, bold: true, size: 11, color: { argb: WHITE } };
    cell.fill = solid(BRAND);
    cell.border = thinBorder;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
};

const styleBodyCell = (cell: ExcelJS.Cell, striped: boolean, horizontal: 'left' | 'center'): void => {
  cell.font = { name: FONT, size: 11, color: { argb: TEXT } };
  cell.border = thinBorder;
  cell.alignment = { vertical: 'middle', horizontal, ...(horizontal === 'left' ? { indent: 1 } : {}) };
  if (striped) cell.fill = solid(BRAND_SOFT);
};

const numericValidation: ExcelJS.DataValidation = {
  type: 'decimal',
  operator: 'between',
  allowBlank: true,
  formulae: [-60, 60],
  showErrorMessage: true,
  errorTitle: 'Solo números',
  error: 'Escribe un número de días (Semana Santa en negativo, p. ej. -3).',
};

const addEmployeesSheet = (workbook: ExcelJS.Workbook, year: number, employees: VacationTemplateEmployee[]): void => {
  const sheet = workbook.addWorksheet(VACATION_TEMPLATE_SHEET, {
    views: [{ state: 'frozen', ySplit: 2, showGridLines: false }],
    properties: { defaultRowHeight: ROW_HEIGHT },
  });
  sheet.columns = WIDTHS.map((width) => ({ width }));

  sheet.mergeCells(1, 1, 1, HEADERS.length);
  sheet.getCell('A1').value = `UNILABOR · Vacaciones ${year}`;
  styleTitle(sheet.getCell('A1'));
  sheet.getRow(1).height = TITLE_HEIGHT;

  const header = sheet.getRow(2);
  header.values = [...HEADERS];
  styleHeader(header);

  const total = employees.length + SPARE_ROWS;
  for (let index = 0; index < total; index += 1) {
    const row = sheet.getRow(index + 3);
    const employee = employees[index];
    if (employee) row.values = [employee.full_name, employee.email ?? '', employee.hire_date ?? null];
    row.height = ROW_HEIGHT;
    const striped = index % 2 === 1;
    for (let c = 1; c <= HEADERS.length; c += 1) {
      const cell = row.getCell(c);
      styleBodyCell(cell, striped, c <= 2 ? 'left' : 'center');
      if (c === 3) cell.numFmt = 'dd/mm/yyyy';
      if (c >= FIRST_NUMERIC_COLUMN) cell.dataValidation = numericValidation;
    }
  }
};

const INSTRUCTIONS = (year: number): string[] => [
  `Vacaciones ${year}: una fila por colaborador. El correo identifica al colaborador (no lo cambies).`,
  'TOTAL DÍAS VACACIONES: días del año. SEMANA SANTA: días que se descuentan, en negativo (p. ej. -3).',
  'ENE-JUN y JUL-DIC: días que el colaborador puede elegir en cada semestre, ya sin Semana Santa.',
  'Regla: TOTAL − SEMANA SANTA = ENE-JUN + JUL-DIC. Si no cuadra, el asistente pide aceptarlo como criterio especial con su motivo.',
  'Escribe solo números (0 si no aplica). Medios días con punto decimal: 0.5.',
];

const addInstructionsSheet = (workbook: ExcelJS.Workbook, year: number): void => {
  const sheet = workbook.addWorksheet('Instrucciones', {
    views: [{ showGridLines: false }],
    properties: { defaultRowHeight: ROW_HEIGHT },
  });
  sheet.columns = [{ width: 8 }, { width: 125 }];

  sheet.mergeCells('A1:B1');
  sheet.getCell('A1').value = `Cómo llenar la plantilla de vacaciones ${year}`;
  styleTitle(sheet.getCell('A1'));
  sheet.getRow(1).height = TITLE_HEIGHT;

  const header = sheet.getRow(2);
  header.values = ['#', 'INDICACIÓN'];
  styleHeader(header);

  INSTRUCTIONS(year).forEach((text, index) => {
    const row = sheet.getRow(index + 3);
    row.values = [index + 1, text];
    row.height = ROW_HEIGHT;
    const striped = index % 2 === 1;
    styleBodyCell(row.getCell(1), striped, 'center');
    styleBodyCell(row.getCell(2), striped, 'left');
    row.getCell(1).font = { name: FONT, bold: true, size: 11, color: { argb: BRAND } };
  });

  const footer = sheet.getRow(INSTRUCTIONS(year).length + 4);
  footer.height = ROW_HEIGHT;
  footer.getCell(2).value = `Hoja de datos: «${VACATION_TEMPLATE_SHEET}». Las filas en blanco al final se ignoran al importar.`;
  footer.getCell(2).font = { name: FONT, italic: true, size: 10, color: { argb: MUTED } };
  footer.getCell(2).alignment = { vertical: 'middle', indent: 1 };
};

/** Libro de la plantilla: hoja de colaboradores (prellenada) e instrucciones. */
export const renderVacationTemplate = async (year: number, employees: VacationTemplateEmployee[]): Promise<Buffer> => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SafeDoc · UNILABOR';
  workbook.created = new Date();
  addEmployeesSheet(workbook, year, employees);
  addInstructionsSheet(workbook, year);
  return Buffer.from(await workbook.xlsx.writeBuffer());
};
