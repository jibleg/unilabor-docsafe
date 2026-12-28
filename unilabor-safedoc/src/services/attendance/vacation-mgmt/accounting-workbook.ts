import ExcelJS from 'exceljs';
import { formatFormDate, resolveFormLogo } from '../../rh-form-pdf.kit';
import type { AccountingRow } from './accounting.service';

/** Excel de la relacion quincenal para Contabilidad, listo para filtrar e imprimir en carta horizontal. */

const BLUE = 'FF0B4F8A';
const BLUE_SOFT = 'FFEAF1F8';
const LINE = 'FFD5DEE8';
const FONT = 'Arial';
const HEADER_ROW = 5;

const COLUMNS: Array<{ title: string; width: number; centered?: boolean; numFmt?: string }> = [
  { title: 'NO. EMPLEADO', width: 20 },
  { title: 'COLABORADOR', width: 38 },
  { title: 'SUCURSAL', width: 26 },
  { title: 'PUESTO', width: 38 },
  { title: 'INICIO', width: 13, centered: true, numFmt: 'dd/mm/yyyy' },
  { title: 'FIN', width: 13, centered: true, numFmt: 'dd/mm/yyyy' },
  { title: 'DÍAS DEL SEMESTRE', width: 17, centered: true },
  { title: 'AUTORIZADOS', width: 19, centered: true },
  { title: 'SOLICITADOS', width: 19, centered: true },
  { title: 'NO SOLICITADOS', width: 22, centered: true },
  { title: 'FOLIO', width: 22 },
];
const LAST = COLUMNS.length;

/** Fecha real de Excel (se puede ordenar y filtrar), sin corrimiento de zona horaria. */
const excelDate = (date: string): Date => new Date(`${date}T00:00:00Z`);
const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

const drawHeading = (workbook: ExcelJS.Workbook, sheet: ExcelJS.Worksheet, from: string, to: string, count: number) => {
  const lines: Array<[string, Partial<ExcelJS.Font>, number]> = [
    ['RELACIÓN DE VACACIONES PARA PRIMA VACACIONAL', { bold: true, size: 15, color: { argb: BLUE } }, 24],
    [`Del ${formatFormDate(from)} al ${formatFormDate(to)} · ${count} ${count === 1 ? 'colaborador' : 'colaboradores'}`, { size: 11 }, 18],
    ['Los días no incluyen los colectivos. «Solicitados»: pendientes de resolver por Recursos Humanos.', { italic: true, size: 9, color: { argb: 'FF5B6B7B' } }, 18],
  ];
  lines.forEach(([text, font, height], index) => {
    const row = index + 1;
    sheet.mergeCells(row, 3, row, LAST);
    sheet.getRow(row).height = height;
    const cell = sheet.getCell(row, 3);
    cell.value = text;
    cell.font = { name: FONT, ...font };
    cell.alignment = { vertical: 'middle' };
  });
  sheet.getRow(HEADER_ROW - 1).height = 8;
  const logo = resolveFormLogo();
  if (!logo) return;
  // Medidas del PNG (cabecera IHDR) para no deformarlo.
  const height = 66;
  const width = Math.round((logo.readUInt32BE(16) / logo.readUInt32BE(20)) * height);
  const imageId = workbook.addImage({ base64: logo.toString('base64'), extension: 'png' });
  sheet.addImage(imageId, { tl: { col: 0.15, row: 0.15 }, ext: { width, height } });
};

export const buildAccountingSheet = async (report: { period_from: string; period_to: string; snapshot: AccountingRow[] }): Promise<Buffer> => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'UNILABOR · SafeDoc';
  const sheet = workbook.addWorksheet('Vacaciones', {
    views: [{ state: 'frozen', ySplit: HEADER_ROW, showGridLines: false }],
    pageSetup: {
      paperSize: 1 as ExcelJS.PaperSize, // Carta
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: `${HEADER_ROW}:${HEADER_ROW}`,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
    headerFooter: { oddFooter: '&R&8Página &P de &N' },
  });
  sheet.columns = COLUMNS.map(({ width }) => ({ width }));
  drawHeading(workbook, sheet, report.period_from, report.period_to, report.snapshot.length);

  const header = sheet.getRow(HEADER_ROW);
  header.height = 32;
  COLUMNS.forEach(({ title, centered }, index) => {
    const cell = header.getCell(index + 1);
    cell.value = title;
    cell.font = { name: FONT, bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = fill(BLUE);
    cell.alignment = { vertical: 'middle', wrapText: true, ...(centered ? { horizontal: 'center' } : { horizontal: 'left', indent: 1 }) };
  });

  report.snapshot.forEach((item, rowIndex) => {
    const values = [
      item.employee_code, item.full_name, item.branch_name, item.position, excelDate(item.start_date), excelDate(item.end_date),
      item.semester_days, item.authorized_days, item.requested_days, item.unrequested_days, item.folio,
    ];
    const row = sheet.getRow(HEADER_ROW + 1 + rowIndex);
    row.height = 20;
    COLUMNS.forEach(({ centered, numFmt }, index) => {
      const cell = row.getCell(index + 1);
      cell.value = values[index] ?? null;
      cell.font = { name: FONT, size: 10, bold: index === 6 };
      if (numFmt) cell.numFmt = numFmt;
      if (rowIndex % 2 === 1) cell.fill = fill(BLUE_SOFT);
      cell.border = { bottom: { style: 'thin', color: { argb: LINE } } };
      cell.alignment = { vertical: 'middle', ...(centered ? { horizontal: 'center' } : { horizontal: 'left', indent: 1 }) };
    });
  });
  if (report.snapshot.length > 0) {
    sheet.autoFilter = { from: { row: HEADER_ROW, column: 1 }, to: { row: HEADER_ROW + report.snapshot.length, column: LAST } };
  } else {
    sheet.getCell(HEADER_ROW + 1, 1).value = 'Ningún colaborador inicia su primera vacación del semestre en este periodo.';
    sheet.getCell(HEADER_ROW + 1, 1).font = { name: FONT, size: 10, italic: true };
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
};
