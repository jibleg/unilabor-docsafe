import ExcelJS from 'exceljs';
import { ANA_REG_053 } from './ana-reg-053.format';
import type { AnnualDashboard, DashboardCell } from './dashboard.service';
import type { SigmaLabel } from './performance-calc';

/** Excel del tablero anual: sigma, sesgo e IET por mes y el resumen del año. */

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const monthHeader = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

const SIGMA_FILL: Record<SigmaLabel, string> = {
  Excelente: 'FFBBF7D0',
  'Muy bueno': 'FFD9F99D',
  Bueno: 'FFFEF08A',
  Pobre: 'FFFED7AA',
  Inaceptable: 'FFFECACA',
};
const REJECTED_FILL = 'FFFECACA';
const ACCEPTED_FILL = 'FFECFCCB';
const HEADER_FILL = 'FF3F6212';

type Metric = { title: string; value: (cell: DashboardCell) => number; fill: (cell: DashboardCell) => string; format: string };

const METRICS: Metric[] = [
  { title: 'Sigma', value: (c) => c.sigma, fill: (c) => SIGMA_FILL[c.sigma_label], format: '0.00' },
  {
    title: 'Sesgo %',
    value: (c) => c.bias,
    fill: (c) => (c.bias_index !== null && c.bias_index > 1 ? REJECTED_FILL : ACCEPTED_FILL),
    format: '0.00',
  },
  { title: 'IET', value: (c) => c.te_index, fill: (c) => (c.te_index > 1 ? REJECTED_FILL : ACCEPTED_FILL), format: '0.00' },
];

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const solid = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
};

const titleRows = (sheet: ExcelJS.Worksheet, data: AnnualDashboard, subtitle: string, width: number) => {
  sheet.addRow([`${ANA_REG_053.code} · ${ANA_REG_053.title}`]).font = { bold: true, size: 12 };
  sheet.addRow([`${data.branch.name} · ${data.year} · ${subtitle}`]).font = { size: 10, color: { argb: 'FF475569' } };
  sheet.mergeCells(1, 1, 1, width);
  sheet.mergeCells(2, 1, 2, width);
  sheet.addRow([]);
};

const header = (row: ExcelJS.Row) => {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
    cell.fill = solid(HEADER_FILL);
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thin;
  });
  row.height = 28;
};

const addMetricSheet = (workbook: ExcelJS.Workbook, data: AnnualDashboard, metric: Metric) => {
  const sheet = workbook.addWorksheet(metric.title.replace('%', 'pct'), { views: [{ state: 'frozen', xSplit: 2, ySplit: 4 }] });
  const width = 2 + data.months.length;
  titleRows(sheet, data, `${metric.title} unificado por mes`, width);
  header(sheet.addRow(['Área', 'Analito', ...data.months.map(monthHeader)]));
  for (const analyte of data.analytes) {
    const row = sheet.addRow([
      analyte.area_name,
      analyte.analyte_name,
      ...data.months.map((m) => (analyte.months[m] ? round2(metric.value(analyte.months[m]!)) : null)),
    ]);
    data.months.forEach((month, i) => {
      const cell = row.getCell(3 + i);
      const value = analyte.months[month];
      cell.border = thin;
      cell.alignment = { horizontal: 'center' };
      if (value) {
        cell.numFmt = metric.format;
        cell.fill = solid(metric.fill(value));
      } else if (analyte.no_data_months[month]) {
        cell.value = 'Sin datos';
        cell.font = { italic: true, size: 8, color: { argb: 'FF64748B' } };
        cell.note = `${analyte.no_data_months[month]!.reason_label}: ${analyte.no_data_months[month]!.explanation}`;
      } else if (analyte.partial_months.includes(month)) {
        cell.value = 'Incompleto';
        cell.font = { italic: true, size: 8, color: { argb: 'FF94A3B8' } };
      }
    });
    row.getCell(1).border = thin;
    row.getCell(2).border = thin;
  }
  sheet.getColumn(1).width = 18;
  sheet.getColumn(2).width = 24;
  for (let i = 0; i < data.months.length; i += 1) sheet.getColumn(3 + i).width = 10;
};

const addSummarySheet = (workbook: ExcelJS.Workbook, data: AnnualDashboard) => {
  const sheet = workbook.addWorksheet('Resumen', { views: [{ state: 'frozen', ySplit: 4 }] });
  titleRows(sheet, data, 'Resumen por mes', 8);
  header(sheet.addRow(['Mes', 'Analitos', 'Evaluados', 'Aceptables', 'No aceptables', '% aceptable', 'Sigma < 4', 'Registro firmado']));
  for (const m of data.by_month) {
    const closed = m.closures.filter((c) => c.status === 'CLOSED').length;
    const row = sheet.addRow([
      monthHeader(m.month),
      m.analytes,
      m.evaluated,
      m.acceptable,
      m.rejected,
      m.evaluated ? m.acceptable / m.evaluated : null,
      m.sigma_below_4,
      m.captured && m.closures.length ? `${closed} de ${m.closures.length} áreas` : '—',
    ]);
    row.getCell(6).numFmt = '0.0%';
    row.eachCell((cell) => {
      cell.border = thin;
    });
  }
  const t = data.totals;
  const total = sheet.addRow([
    'Año',
    data.analytes.length,
    t.evaluated,
    t.acceptable,
    t.rejected,
    t.evaluated ? t.acceptable / t.evaluated : null,
    t.sigma_below_4,
    `${t.closed_records} de ${t.expected_records}`,
  ]);
  total.font = { bold: true };
  total.getCell(6).numFmt = '0.0%';
  sheet.addRow([]);
  sheet.addRow([`Seguimientos del año: ${t.followups_closed} cerrados, ${t.followups_open} sin cerrar, ${t.nonconformities} incumplimientos.`]);
  sheet.addRow(['Sigma: Excelente > 6, Muy bueno > 5, Bueno > 4, Pobre > 3, Inaceptable ≤ 3. IET e índice de sesgo: aceptable hasta 1.00.']);
  [10, 10, 11, 11, 13, 12, 10, 18].forEach((w, i) => {
    sheet.getColumn(i + 1).width = w;
  });
};

export const buildDashboardWorkbook = async (data: AnnualDashboard): Promise<Buffer> => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SafeDoc';
  workbook.created = new Date();
  addSummarySheet(workbook, data);
  for (const metric of METRICS) addMetricSheet(workbook, data, metric);
  return Buffer.from(await workbook.xlsx.writeBuffer());
};
