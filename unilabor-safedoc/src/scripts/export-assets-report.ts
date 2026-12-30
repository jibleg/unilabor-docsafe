/**
 * Reporte de auditoria (Excel) de TODOS los activos del inventario ISO 15189.
 *
 * NO es una ruta HTTP: corre por linea de comandos contra la BD configurada
 * en `.env` (las mismas variables DB_* que el migrate runner / import-inventory).
 * Es de SOLO LECTURA (un SELECT), no modifica datos.
 *
 * Uso:
 *   npm run export:assets-report -- [--out <ruta.xlsx>] [--only-active] [--from-json <filas.json>] [--source <texto>]
 *
 *   --out <ruta.xlsx>   ruta de salida (por defecto reports/reporte-auditoria-activos-<fecha>.xlsx)
 *   --only-active       excluye activos eliminados (is_active = FALSE); por defecto incluye TODOS
 *                        para trazabilidad completa de auditoria.
 *   --from-json <ruta>  toma las filas de un JSON (salida de buildAssetQuery) en lugar de consultar la BD
 *   --source <texto>    texto de la linea "Fuente" del encabezado
 *
 * Las columnas sin ningun dato en todo el inventario se omiten y se avisan en consola.
 */
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import ExcelJS from 'exceljs';
import pool from '../config/db';
import { buildAssetQuery } from '../services/helpdesk-asset.service';
import { resolveFormLogo } from '../services/rh-form-pdf.kit';

interface CliArgs {
  out: string;
  onlyActive: boolean;
  fromJson: string | null;
  source: string;
}

type AssetRow = Record<string, unknown>;
type CellValue = string | number | Date | null;

interface ReportColumn {
  header: string;
  width: number;
  group: keyof typeof GROUPS;
  value: (row: AssetRow) => CellValue;
  centered?: boolean;
  numFmt?: string;
  /** Colores de la celda segun su valor. */
  tone?: Record<string, Tone>;
}

interface Tone {
  fill: string;
  text: string;
}

const FONT = 'Arial';
const BLUE = 'FF0B4F8A';
const LINE = 'FFD5DEE8';
const MUTED = 'FF5B6B7B';
const HEADER_ROW = 6;
const UTC_OFFSET_MS = 6 * 60 * 60 * 1000;

const GROUPS = {
  id: { title: 'IDENTIFICACIÓN', color: BLUE },
  place: { title: 'UBICACIÓN Y RESPONSABLE', color: 'FF0F766E' },
  detail: { title: 'DATOS DEL EQUIPO', color: 'FF6D28D9' },
  buy: { title: 'ADQUISICIÓN Y SERVICIO', color: 'FFB45309' },
  parts: { title: 'COMPONENTES', color: 'FF0369A1' },
  control: { title: 'CONTROL DEL REGISTRO', color: 'FF475569' },
} as const;

const UNIT_TONES: Record<string, Tone> = {
  'UNILABOR CENTRO': { fill: 'FFDBEAFE', text: 'FF1E40AF' },
  'UNILABOR CIDE': { fill: 'FFCCFBF1', text: 'FF115E59' },
  'UNILABOR LOMAS': { fill: 'FFFCE7F3', text: 'FF9D174D' },
};
const CATEGORY_TONES: Record<string, Tone> = {
  'Equipo de laboratorio': { fill: 'FFEDE9FE', text: 'FF5B21B6' },
  'Equipo de computo': { fill: 'FFE0F2FE', text: 'FF075985' },
  Mobiliario: { fill: 'FFFEF3C7', text: 'FF92400E' },
  'Equipo de refrigeracion': { fill: 'FFCFFAFE', text: 'FF155E75' },
  'Equipo de transporte': { fill: 'FFFFE4E6', text: 'FF9F1239' },
};
const GREEN: Tone = { fill: 'FFDCFCE7', text: 'FF166534' };
const AMBER: Tone = { fill: 'FFFEF3C7', text: 'FF92400E' };
const RED: Tone = { fill: 'FFFEE2E2', text: 'FF991B1B' };

const text = (key: string) => (row: AssetRow): CellValue => {
  const value = row[key];
  return value === null || value === undefined ? null : String(value).trim() || null;
};
/** Fecha real de Excel (se ordena y se filtra), sin corrimiento de zona horaria. */
const day = (key: string) => (row: AssetRow): CellValue => {
  const raw = row[key];
  if (!raw) return null;
  // pg entrega las columnas DATE como medianoche local.
  const [year, month, date] = raw instanceof Date
    ? [raw.getFullYear(), raw.getMonth() + 1, raw.getDate()]
    : String(raw).slice(0, 10).split('-').map(Number);
  // Excel no admite fechas anteriores a 1900 (errores de captura): se muestran como texto.
  if (year! < 1900) return [date, month].map((part) => String(part).padStart(2, '0')).concat(String(year).padStart(4, '0')).join('/');
  return new Date(Date.UTC(year!, month! - 1, date));
};
/** Fecha y hora en horario de Mexico (UTC-6 fijo). */
const moment = (key: string) => (row: AssetRow): CellValue => {
  const value = row[key];
  return value ? new Date(new Date(value as string | Date).getTime() - UTC_OFFSET_MS) : null;
};
const DATE = { width: 16, centered: true, numFmt: 'dd/mm/yyyy' };
const DATE_TIME = { width: 19, centered: true, numFmt: 'dd/mm/yyyy hh:mm' };

const COLUMNS: ReportColumn[] = [
  { header: 'CÓDIGO', group: 'id', width: 21, value: text('asset_code') },
  { header: 'NOMBRE', group: 'id', width: 36, value: text('name') },
  { header: 'CATEGORÍA', group: 'id', width: 25, value: text('category_name'), tone: CATEGORY_TONES },
  { header: 'ESTADO OPERATIVO', group: 'id', width: 25, centered: true, value: text('operational_status_name'), tone: { Operativo: GREEN, 'Operativo condicionado': AMBER, Retirado: RED } },
  { header: 'UNIDAD', group: 'place', width: 21, centered: true, value: text('unit_name'), tone: UNIT_TONES },
  { header: 'ÁREA', group: 'place', width: 40, value: text('area_name') },
  { header: 'UBICACIÓN FÍSICA', group: 'place', width: 28, value: text('location_name') },
  { header: 'RESPONSABLE TÉCNICO', group: 'place', width: 36, value: text('responsible_employee_name') },
  { header: 'CÓDIGO DEL RESPONSABLE', group: 'place', width: 19, centered: true, value: text('responsible_employee_code') },
  { header: 'ASIGNADO A', group: 'place', width: 36, value: text('assigned_employee_name') },
  { header: 'MARCA', group: 'detail', width: 24, value: text('brand_name') },
  { header: 'MODELO', group: 'detail', width: 26, value: text('model') },
  { header: 'NÚMERO DE SERIE', group: 'detail', width: 28, value: text('serial_number') },
  { header: 'DESCRIPCIÓN', group: 'detail', width: 38, value: text('description') },
  { header: 'INFORMACIÓN COMPLEMENTARIA', group: 'detail', width: 46, value: text('complementary_info') },
  { header: 'CRITICIDAD', group: 'detail', width: 16, centered: true, value: text('criticality_name') },
  { header: 'MODALIDAD DE COMPRA', group: 'buy', width: 18, centered: true, value: text('purchase_modality_name') },
  { header: 'CONDICIÓN DE COMPRA', group: 'buy', width: 18, centered: true, value: text('purchase_condition_name') },
  { header: 'PROVEEDOR', group: 'buy', width: 26, value: text('supplier_name') },
  { header: 'FECHA DE ADQUISICIÓN', group: 'buy', ...DATE, value: day('acquired_on') },
  { header: 'VIGENCIA DE GARANTÍA', group: 'buy', ...DATE, value: day('warranty_expires_on') },
  { header: 'FECHA DE RECEPCIÓN', group: 'buy', ...DATE, value: day('received_on') },
  { header: 'CONDICIÓN DE RECEPCIÓN', group: 'buy', width: 22, centered: true, value: text('receipt_condition_name') },
  { header: 'PUESTA EN SERVICIO', group: 'buy', ...DATE, value: day('placed_in_service_on') },
  { header: 'FECHA DE BAJA', group: 'buy', ...DATE, value: day('decommissioned_on') },
  { header: 'MOTIVO DE BAJA', group: 'buy', width: 22, value: text('disposal_reason_name') },
  { header: 'ACTIVO PADRE', group: 'parts', width: 21, value: text('parent_asset_code') },
  { header: 'ES COMPONENTE', group: 'parts', width: 18, centered: true, value: (row) => (row.parent_asset_id ? 'Sí' : 'No') },
  { header: 'CANTIDAD DE COMPONENTES', group: 'parts', width: 19, centered: true, value: (row) => Number(row.component_count ?? 0) },
  { header: 'CÓDIGO ANTERIOR', group: 'control', width: 21, value: text('inventory_legacy_code') },
  { header: 'ESTADO DE REVISIÓN', group: 'control', width: 18, centered: true, value: (row) => (row.review_status === 'REVIEWED' ? 'Revisado' : 'Pendiente'), tone: { Revisado: GREEN, Pendiente: AMBER } },
  { header: 'REVISADO POR', group: 'control', width: 28, value: text('reviewed_by_name') },
  { header: 'REVISADO EL', group: 'control', ...DATE_TIME, value: moment('reviewed_at') },
  { header: 'VIGENTE', group: 'control', width: 14, centered: true, value: (row) => (row.is_active ? 'Sí' : 'No'), tone: { Sí: GREEN, No: RED } },
  { header: 'NOTAS', group: 'control', width: 36, value: text('notes') },
  { header: 'CREADO EL', group: 'control', ...DATE_TIME, value: moment('created_at') },
  { header: 'ACTUALIZADO EL', group: 'control', ...DATE_TIME, value: moment('updated_at') },
];

const localToday = () => new Date(Date.now() - UTC_OFFSET_MS).toISOString().slice(0, 10);
const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const THIN_LINE: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: LINE } };

const parseArgs = (): CliArgs => {
  const args = process.argv.slice(2);
  const optionValue = (name: string) => {
    const index = args.indexOf(name);
    return index >= 0 && args[index + 1] ? resolve(args[index + 1] as string) : null;
  };
  return {
    out: optionValue('--out') ?? resolve(process.cwd(), 'reports', `reporte-auditoria-activos-${localToday()}.xlsx`),
    onlyActive: args.includes('--only-active'),
    fromJson: optionValue('--from-json'),
    source: args.includes('--source') ? String(args[args.indexOf('--source') + 1] ?? '') : 'SafeDoc, módulo de Activos',
  };
};

const loadAssets = async ({ onlyActive, fromJson }: CliArgs): Promise<AssetRow[]> => {
  if (fromJson) {
    const rows = JSON.parse(readFileSync(fromJson, 'utf8')) as AssetRow[];
    return onlyActive ? rows.filter((row) => row.is_active) : rows;
  }
  const whereClause = onlyActive ? 'WHERE a.is_active = TRUE' : '';
  return (await pool.query(`${buildAssetQuery()} ${whereClause} ORDER BY a.asset_code ASC;`)).rows;
};

const drawHeading = (workbook: ExcelJS.Workbook, sheet: ExcelJS.Worksheet, title: string, subtitle: string, source: string, textColumn: number) => {
  [26, 20, 18, 8].forEach((height, index) => { sheet.getRow(index + 1).height = height; });
  const lines: Array<[string, Partial<ExcelJS.Font>]> = [
    [title, { bold: true, size: 16, color: { argb: BLUE } }],
    [subtitle, { size: 11 }],
    [`Fuente: ${source}`, { italic: true, size: 9, color: { argb: MUTED } }],
  ];
  lines.forEach(([value, font], index) => {
    const cell = sheet.getCell(index + 1, textColumn);
    cell.value = value;
    cell.font = { name: FONT, ...font };
    cell.alignment = { vertical: 'middle' };
  });
  const logo = resolveFormLogo();
  if (!logo) return;
  // Medidas del PNG (cabecera IHDR) para no deformarlo.
  const height = 74;
  const width = Math.round((logo.readUInt32BE(16) / logo.readUInt32BE(20)) * height);
  const imageId = workbook.addImage({ base64: logo.toString('base64'), extension: 'png' });
  sheet.addImage(imageId, { tl: { col: 0.1, row: 0.1 }, ext: { width, height } });
};

const pageSetup = (orientation: 'landscape' | 'portrait', titleRows?: string): Partial<ExcelJS.PageSetup> => ({
  paperSize: (orientation === 'landscape' ? 5 : 1) as ExcelJS.PaperSize, // Oficio / Carta
  orientation,
  fitToPage: true,
  fitToWidth: 1,
  fitToHeight: 0,
  ...(titleRows ? { printTitlesRow: titleRows } : {}),
  margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.5, header: 0.2, footer: 0.2 },
});

const headerCell = (cell: ExcelJS.Cell, value: string, color: string, size = 10) => {
  cell.value = value;
  cell.font = { name: FONT, bold: true, size, color: { argb: 'FFFFFFFF' } };
  cell.fill = fill(color);
  cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  cell.border = { left: { style: 'thin', color: { argb: 'FFFFFFFF' } }, right: { style: 'thin', color: { argb: 'FFFFFFFF' } } };
};

const buildAssetsSheet = (workbook: ExcelJS.Workbook, rows: AssetRow[], columns: ReportColumn[], title: string, subtitle: string, source: string) => {
  const sheet = workbook.addWorksheet('ACTIVOS', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: HEADER_ROW, showGridLines: false, zoomScale: 90 }],
    pageSetup: pageSetup('landscape', `${HEADER_ROW}:${HEADER_ROW}`),
    headerFooter: { oddFooter: '&L&8UNILABOR · Inventario de activos&R&8Página &P de &N' },
    properties: { tabColor: { argb: BLUE } },
  });
  sheet.columns = columns.map(({ width }) => ({ width }));
  drawHeading(workbook, sheet, title, subtitle, source, 3);

  // Banda de grupos sobre los encabezados.
  sheet.getRow(HEADER_ROW - 1).height = 18;
  for (const [group, { title: groupTitle, color }] of Object.entries(GROUPS)) {
    const first = columns.findIndex((column) => column.group === group) + 1;
    const last = first + columns.filter((column) => column.group === group).length - 1;
    if (first === 0) continue;
    for (let column = first; column <= last; column += 1) headerCell(sheet.getCell(HEADER_ROW - 1, column), '', color, 9);
    sheet.getCell(HEADER_ROW - 1, first).value = groupTitle;
    // Los paneles congelados terminan en la columna 2: ese grupo no se combina completo.
    sheet.mergeCells(HEADER_ROW - 1, first, HEADER_ROW - 1, group === 'id' ? 2 : last);
  }
  sheet.getRow(HEADER_ROW).height = 34;
  columns.forEach(({ header, group }, index) => headerCell(sheet.getCell(HEADER_ROW, index + 1), header, GROUPS[group].color));

  rows.forEach((asset, rowIndex) => {
    const row = sheet.getRow(HEADER_ROW + 1 + rowIndex);
    let lines = 1;
    columns.forEach(({ value, centered, numFmt, tone, width }, index) => {
      const cell = row.getCell(index + 1);
      const content = value(asset);
      const colors = tone?.[String(content)];
      cell.value = content;
      cell.font = { name: FONT, size: 10, bold: index === 0 || Boolean(colors), color: { argb: colors?.text ?? (index === 0 ? BLUE : 'FF1F2937') } };
      if (colors) cell.fill = fill(colors.fill);
      if (numFmt) cell.numFmt = numFmt;
      cell.border = { bottom: THIN_LINE, right: THIN_LINE };
      cell.alignment = { vertical: 'middle', wrapText: true, ...(centered ? { horizontal: 'center' } : { horizontal: 'left', indent: 1 }) };
      if (typeof content === 'string') lines = Math.max(lines, Math.ceil((content.length * 1.2) / (width - 3)));
    });
    row.height = Math.max(20, lines * 13.5 + 4);
  });
  sheet.autoFilter = { from: { row: HEADER_ROW, column: 1 }, to: { row: HEADER_ROW + rows.length, column: columns.length } };
};

/** Conteos por area, categoria y estado; las formulas apuntan a la hoja ACTIVOS. */
const buildSummarySheet = (workbook: ExcelJS.Workbook, rows: AssetRow[], columns: ReportColumn[], subtitle: string, source: string) => {
  const sheet = workbook.addWorksheet('RESUMEN', {
    views: [{ showGridLines: false }],
    pageSetup: pageSetup('portrait'),
    properties: { tabColor: { argb: 'FF0F766E' } },
  });
  const units = [...new Set(rows.map((row) => String(row.unit_name ?? '')))].filter(Boolean).sort();
  const totalColumn = units.length + 2;
  sheet.columns = [{ width: 56 }, ...units.map(() => ({ width: 21 })), { width: 14 }];
  drawHeading(workbook, sheet, 'RESUMEN DE ACTIVOS', subtitle, source, 2);

  const range = (header: string) => {
    const letter = sheet.getColumn(columns.findIndex((column) => column.header === header) + 1).letter;
    return `ACTIVOS!$${letter}$${HEADER_ROW + 1}:$${letter}$${HEADER_ROW + rows.length}`;
  };
  const unitRange = range('UNIDAD');
  let cursor = HEADER_ROW;

  const drawTable = (header: string, key: string, color: string, tones?: Record<string, Tone>) => {
    const counts = new Map<string, number>();
    rows.forEach((row) => { const name = String(row[key] ?? ''); if (name) counts.set(name, (counts.get(name) ?? 0) + 1); });
    const names = [...counts.keys()].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a.localeCompare(b, 'es'));
    const first = cursor + 1;
    const last = cursor + names.length;
    const totalRow = last + 1;
    sheet.getRow(cursor).height = 26;
    [header, ...units, 'TOTAL'].forEach((value, index) => headerCell(sheet.getCell(cursor, index + 1), value, color));

    [...names, null].forEach((name, nameIndex) => {
      const rowNumber = first + nameIndex;
      sheet.getRow(rowNumber).height = 19;
      const matches = name === null ? rows.filter((row) => row[key]) : rows.filter((row) => row[key] === name);
      for (let column = 1; column <= totalColumn; column += 1) {
        const cell = sheet.getCell(rowNumber, column);
        const letter = sheet.getColumn(column).letter;
        if (column === 1) {
          cell.value = name ?? 'TOTAL';
        } else {
          const unit = units[column - 2];
          const result = unit ? matches.filter((row) => row.unit_name === unit).length : matches.length;
          let formula = `SUM(${letter}${first}:${letter}${last})`;
          if (name !== null) {
            formula = unit
              ? `COUNTIFS(${range(header)},$A${rowNumber},${unitRange},${letter}$${first - 1})`
              : `COUNTIFS(${range(header)},$A${rowNumber})`;
          }
          cell.value = { formula, result };
          cell.numFmt = '#,##0;-#,##0;"–"';
        }
        const tone = column === 1 && name ? tones?.[name] : undefined;
        const strong = name === null || column === totalColumn || Boolean(tone);
        cell.font = { name: FONT, size: 10, bold: strong, color: { argb: tone?.text ?? (name === null ? color : 'FF1F2937') } };
        if (tone) cell.fill = fill(tone.fill);
        if (name === null) cell.fill = fill('FFEAF1F8');
        cell.border = name === null ? { top: { style: 'medium', color: { argb: color } } } : { bottom: THIN_LINE };
        cell.alignment = { vertical: 'middle', horizontal: column === 1 ? 'left' : 'center', ...(column === 1 ? { indent: 1 } : {}) };
      }
    });
    cursor = totalRow + 2;
  };

  drawTable('CATEGORÍA', 'category_name', GROUPS.detail.color, CATEGORY_TONES);
  drawTable('ESTADO OPERATIVO', 'operational_status_name', GROUPS.buy.color, { Operativo: GREEN, 'Operativo condicionado': AMBER, Retirado: RED });
  drawTable('ÁREA', 'area_name', GROUPS.place.color);
};

const run = async () => {
  const args = parseArgs();
  console.log(`Leyendo activos (${args.onlyActive ? 'solo vigentes' : 'todos, incluye eliminados'})...`);
  const rows = await loadAssets(args);
  if (rows.length === 0) throw new Error('No se encontraron activos.');

  const hasData = (column: ReportColumn) => rows.some((row) => column.value(row) !== null);
  const columns = COLUMNS.filter((column) => hasData(column) && !(args.onlyActive && column.header === 'VIGENTE'));
  const omitted = COLUMNS.filter((column) => !hasData(column)).map((column) => column.header);

  const [year, month, date] = localToday().split('-');
  const count = rows.length.toLocaleString('es-MX');
  const subtitle = `${count} activos ${args.onlyActive ? 'vigentes' : 'registrados, incluye eliminados'} · Generado el ${date}/${month}/${year}`;
  const title = args.onlyActive ? 'CONCENTRADO DE ACTIVOS VIGENTES' : 'CONCENTRADO DE ACTIVOS';

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'UNILABOR · SafeDoc';
  workbook.created = new Date();
  buildAssetsSheet(workbook, rows, columns, title, subtitle, args.source);
  buildSummarySheet(workbook, rows, columns, subtitle, args.source);

  const outDir = dirname(args.out);
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  await workbook.xlsx.writeFile(args.out);
  console.log(`${rows.length} activos, ${columns.length} columnas. Sin datos, omitidas: ${omitted.join(', ') || 'ninguna'}`);
  console.log(`Reporte generado: ${args.out}`);
};

run()
  .catch((error) => {
    console.error('Error generando el reporte:', error);
    process.exitCode = 1;
  })
  .finally(() => {
    pool.end();
  });
