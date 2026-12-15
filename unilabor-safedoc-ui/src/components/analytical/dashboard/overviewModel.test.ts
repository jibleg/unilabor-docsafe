import { describe, expect, it } from 'vitest';
import type { DashboardMonth, OverviewCell } from '../../../api/service.api-analytical';
import { sdIndex } from './dashboardStyles';
import {
  attentionList,
  decisionPoint,
  defaultCutMonth,
  groupByArea,
  latestEvaluatedMonth,
  reasonsFor,
  recordsFor,
  scopeDetail,
  summarize,
  type ScopeAnalyte,
} from './overviewModel';

const cell = (over: Partial<OverviewCell> = {}): OverviewCell => ({
  verdict: 'A',
  sigma: 6.5,
  sigma_label: 'Excelente',
  te_index: 0.3,
  bias_index: 0.2,
  cv_index: 0.3,
  alert_codes: [],
  followups: { open: 0, closed: 0, nonconformities: 0, nonconformities_open: 0 },
  ...over,
});

const analyte = (id: number, name: string, area: string, months: Record<string, OverviewCell>): ScopeAnalyte => ({
  branch_analyte_id: id,
  analyte_name: name,
  area_name: area,
  is_active: true,
  months,
});

const MONTHS = ['2026-09', '2026-10', '2026-11', '2026-12'];

const glucosa = analyte(1, 'Glucosa', 'Química Clínica', {
  '2026-10': cell({ sigma: 5.4, sigma_label: 'Muy bueno' }),
  '2026-11': cell({ sigma: 3.6, sigma_label: 'Pobre', alert_codes: ['SIGMA_BELOW_4', 'TREND'], followups: { open: 2, closed: 0, nonconformities: 0, nonconformities_open: 0 } }),
});
const urea = analyte(2, 'Urea', 'Química Clínica', {
  '2026-11': cell({ verdict: 'R', sigma: 2.4, sigma_label: 'Inaceptable', te_index: 1.2, alert_codes: ['LEVEL_OUT'], followups: { open: 1, closed: 0, nonconformities: 1, nonconformities_open: 1 } }),
});
const tp = analyte(3, 'TP', 'Coagulación', { '2026-11': cell() });

describe('panorama de desempeño analítico', () => {
  it('el mes de corte por defecto es el último con algo evaluado', () => {
    expect(latestEvaluatedMonth([glucosa, urea, tp], MONTHS)).toBe('2026-11');
    expect(latestEvaluatedMonth([], MONTHS)).toBeNull();
  });

  it('por defecto corta en el último mes terminado, no en el mes en curso', () => {
    const conDiciembre = analyte(9, 'HDL', 'Química Clínica', { '2026-12': cell() });
    expect(defaultCutMonth([glucosa, conDiciembre], MONTHS, new Date(2026, 11, 13))).toBe('2026-11');
    expect(defaultCutMonth([conDiciembre], MONTHS, new Date(2026, 11, 13))).toBe('2026-12');
  });

  it('resume el mes de corte y el año', () => {
    const s = summarize([glucosa, urea, tp], MONTHS, '2026-11');
    expect(s).toMatchObject({ active: 3, evaluated: 3, acceptable: 2, sigmaBelow4: 2, yearEvaluated: 4, yearAcceptable: 3, followupsOpen: 3, nonconformities: 1 });
    expect(s.bands).toEqual({ Excelente: 1, 'Muy bueno': 0, Bueno: 0, Pobre: 1, Inaceptable: 1 });
  });

  it('ordena la atención por gravedad y explica el motivo', () => {
    const list = attentionList([glucosa, urea, tp], MONTHS, '2026-11');
    expect(list.map((i) => i.analyte.analyte_name)).toEqual(['Urea', 'Glucosa']);
    expect(list[0]!.reasons.map((r) => r.label)).toEqual(['No aceptable', 'σ 2.40 inaceptable', 'Nivel fuera de criterio', 'Incumplimiento abierto']);
    expect(list[1]!.reasons.map((r) => r.label)).toEqual(['σ 3.60 < 4', 'Tendencia', 'σ bajó de 5.40 a 3.60']);
  });

  it('un analito sano no entra a la lista', () => {
    expect(reasonsFor(cell(), null)).toEqual([]);
    expect(reasonsFor(cell({ te_index: 0.85 }), null).map((r) => r.label)).toEqual(['IET cerca del límite']);
  });

  it('agrupa por área con el estado del registro del mes', () => {
    const byMonth = [{ month: '2026-11', closures: [{ area_name: 'Coagulación', status: 'CLOSED' }] }] as unknown as DashboardMonth[];
    const rows = groupByArea([glucosa, urea, tp], MONTHS, '2026-11', byMonth);
    expect(rows.map((r) => [r.area_name, r.analytes.length, r.closure])).toEqual([
      ['Coagulación', 1, 'CLOSED'],
      ['Química Clínica', 2, null],
    ]);
  });

  it('el detalle de cada tarjeta lista los analitos que cuenta, primero los que piden atención', () => {
    const list = [
      analyte(1, 'Urea', 'QC', { '2026-11': cell() }),
      analyte(2, 'Glucosa', 'QC', { '2026-11': cell({ sigma: 3.5, sigma_label: 'Pobre' }) }),
      analyte(3, 'HDL', 'QC', { '2026-11': cell({ verdict: 'R', sigma: 5 }) }),
      analyte(4, 'VCM', 'Hema', {}),
      { ...analyte(5, 'RDW', 'Hema', {}), is_active: false },
    ];
    const ids = (kind: Parameters<typeof scopeDetail>[2]) => scopeDetail(list, '2026-11', kind).map((a) => a.branch_analyte_id);
    expect(ids('acceptable')).toEqual([3, 2, 1]);
    expect(ids('sigmaBelow4')).toEqual([2]);
    expect(ids('evaluated')).toEqual([4, 2, 3, 1]);
  });

  it('la gráfica de decisión normaliza contra el error total permitido', () => {
    // sigma = (ETp − |sesgo|) / CV = (10 − 2) / 2 = 4 → x = 20, y = 20, y en la recta σ4 (y = 100 − 4x).
    expect(decisionPoint({ cv: 2, bias: -2, allowable_te: 10 })).toEqual({ x: 20, y: 20 });
    expect(decisionPoint({ cv: 2, bias: 1, allowable_te: 0 })).toBeNull();
  });

  it('cuenta registros firmados solo de meses terminados con captura', () => {
    const byMonth = [
      { month: '2026-10', captured: true, closures: [{ area_name: 'QC', status: 'CLOSED' }, { area_name: 'Coag', status: 'NONE' }] },
      { month: '2026-11', captured: true, closures: [{ area_name: 'QC', status: 'SIGNING' }] },
      { month: '2026-12', captured: true, closures: [{ area_name: 'QC', status: 'NONE' }] },
    ] as unknown as DashboardMonth[];
    expect(recordsFor(byMonth, null, new Date(2026, 11, 13))).toEqual({ closed: 1, expected: 3 });
    expect(recordsFor(byMonth, 'QC', new Date(2026, 11, 13))).toEqual({ closed: 1, expected: 2 });
  });

  it('mide la distancia de la media del laboratorio al grupo en DE', () => {
    // DE = 2.1 × 95.2 / 100 = 2.0; (95.2 − 96.0) / 2.0 = −0.4
    expect(sdIndex({ mean: 95.2, group_mean: 96, sd: 1.9992 })).toBeCloseTo(-0.4, 2);
    expect(sdIndex({ mean: 95.2, group_mean: 96, sd: 0 })).toBeNull();
  });
});
