import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildDashboardWorkbook } from './dashboard-excel';
import type { AnnualDashboard, DashboardCell } from './dashboard.service';

const cell = (sigma: number, teIndex: number): DashboardCell => ({
  verdict: teIndex > 1 ? 'R' : 'A',
  sigma,
  sigma_label: sigma > 6 ? 'Excelente' : sigma > 4 ? 'Bueno' : 'Pobre',
  bias: 1.234567,
  cv: 1.1,
  te: 3,
  cv_index: 0.3,
  bias_index: 0.4,
  te_index: teIndex,
  allowable_te: 9.3,
  allowable_bias: 3.5,
  allowable_cv: 3.5,
  westgard: '13s (N2 R1)',
  levels: [],
  alerts: [],
  alert_codes: [],
  followups: { open: 0, closed: 0, nonconformities: 0, nonconformities_open: 0 },
});

const BANDS = { Excelente: 0, 'Muy bueno': 0, Bueno: 0, Pobre: 0, Inaceptable: 0 };

const data: AnnualDashboard = {
  branch: { id: 2, name: 'UNILABOR CIDE' },
  year: 2026,
  months: ['2026-06', '2026-07', '2026-08'],
  analytes: [
    {
      branch_analyte_id: 1,
      analyte_name: 'Glucosa',
      area_name: 'Química Clínica',
      measurement_unit: 'mg/dL',
      level_count: 2,
      is_active: true,
      months: { '2026-06': cell(6.48, 0.36) },
      partial_months: ['2026-07'],
      no_data_months: { '2026-08': { reason_label: 'Equipo fuera de servicio', explanation: 'Sin pieza.' } },
    },
  ],
  by_month: [
    { month: '2026-06', analytes: 1, captured: true, no_data: 0, evaluated: 1, acceptable: 1, rejected: 0, sigma_below_4: 0, sigma_bands: BANDS, closures: [] },
    { month: '2026-07', analytes: 1, captured: true, no_data: 0, evaluated: 0, acceptable: 0, rejected: 0, sigma_below_4: 0, sigma_bands: BANDS, closures: [] },
    { month: '2026-08', analytes: 1, captured: true, no_data: 1, evaluated: 0, acceptable: 0, rejected: 0, sigma_below_4: 0, sigma_bands: BANDS, closures: [] },
  ],
  totals: {
    evaluated: 1,
    acceptable: 1,
    rejected: 0,
    sigma_below_4: 0,
    followups_open: 0,
    followups_closed: 0,
    nonconformities: 0,
    closed_records: 0,
    expected_records: 2,
  },
};

describe('buildDashboardWorkbook', () => {
  it('arma el resumen y las hojas de sigma, sesgo e IET con valores a 2 decimales', async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await buildDashboardWorkbook(data)) as unknown as ArrayBuffer);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Resumen', 'Sigma', 'Sesgo pct', 'IET']);
    const sigma = workbook.getWorksheet('Sigma')!;
    expect(sigma.getRow(5).getCell(2).value).toBe('Glucosa');
    expect(sigma.getRow(5).getCell(3).value).toBe(6.48);
    expect(sigma.getRow(5).getCell(4).value).toBe('Incompleto');
    expect(sigma.getRow(5).getCell(5).value).toBe('Sin datos');
    expect(String(sigma.getRow(5).getCell(5).note)).toContain('Equipo fuera de servicio');
    expect(workbook.getWorksheet('Sesgo pct')!.getRow(5).getCell(3).value).toBe(1.23);
  });
});
