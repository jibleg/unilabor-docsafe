import { describe, expect, it } from 'vitest';
import { limitsOf, loadHistory } from '../../scripts/analytical/ana-reg-053-history';
import { computeLevel, type LevelResult } from './performance-calc';
import { trendAlerts, type MonthLevels } from './performance-trend';

const SETTINGS = { index_threshold: 0.8, consecutive_months: 3 };
const history = loadHistory();

/** Meses del historico de CIDE para un analito, ya evaluados por nivel. */
const monthsOf = (name: string): MonthLevels[] => {
  const analyte = history.analytes.find((a) => a.name === name)!;
  return history.months.map((m) => ({
    month: m.month,
    levels: m.levels.filter((l) => l.analyte === analyte.excel_name).map((l) => computeLevel(l, limitsOf(analyte))),
  }));
};

const level = (overrides: Partial<LevelResult>): LevelResult => ({
  level: 1,
  cv: 1,
  bias: 1,
  te: 1,
  sigma: 6,
  esc: 4.35,
  cv_index: 0.5,
  bias_index: 0.5,
  te_index: 0.5,
  cv_conclusion: 'A',
  bias_conclusion: 'A',
  te_conclusion: 'A',
  ...overrides,
});

describe('trendAlerts', () => {
  it('detecta la glucosa N2 de CIDE en octubre (IS 0.83 → 0.88 → 0.97, sesgo negativo)', () => {
    const glucose = monthsOf('Glucosa');
    const october = glucose.findIndex((m) => m.month === '2026-10');
    const alerts = trendAlerts(glucose.slice(0, october + 1), SETTINGS);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      code: 'TREND',
      level: 2,
      trend: { indices: ['IS'], months: ['2026-08', '2026-09', '2026-10'] },
    });
    expect(alerts[0]!.message).toContain('IS 0.83 → 0.88 → 0.97 (sesgo negativo)');
  });

  it('en todo el historico jun–nov de CIDE solo hay esa tendencia', () => {
    const found: string[] = [];
    for (const analyte of history.analytes) {
      const months = monthsOf(analyte.name);
      months.forEach((m, i) => {
        for (const alert of trendAlerts(months.slice(0, i + 1), SETTINGS))
          found.push(`${m.month} ${analyte.name} N${alert.level}`);
      });
    }
    expect(found).toEqual(['2026-10 Glucosa N2']);
  });

  it('no hay tendencia si falta un mes de por medio o si hay menos meses que los pedidos', () => {
    const high = (month: string) => ({ month, levels: [level({ te_index: 0.9 })] });
    expect(trendAlerts([high('2026-07'), high('2026-08'), high('2026-09')], SETTINGS)).toHaveLength(1);
    expect(trendAlerts([high('2026-06'), high('2026-08'), high('2026-09')], SETTINGS)).toEqual([]);
    expect(trendAlerts([high('2026-08'), high('2026-09')], SETTINGS)).toEqual([]);
    expect(trendAlerts([high('2026-12'), high('2027-01'), high('2027-02')], SETTINGS)).toHaveLength(1);
  });

  it('el IS cuenta solo con el sesgo del mismo lado', () => {
    const months = ['2026-07', '2026-08', '2026-09'];
    const mixed = months.map((month, i) => ({ month, levels: [level({ bias: i === 1 ? -2 : 2, bias_index: 0.9 })] }));
    const same = months.map((month) => ({ month, levels: [level({ bias: 2, bias_index: 0.9 })] }));
    expect(trendAlerts(mixed, SETTINGS)).toEqual([]);
    expect(trendAlerts(same, SETTINGS)[0]!.message).toContain('(sesgo positivo)');
  });

  it('compara el indice redondeado a 2 decimales y respeta umbral y meses configurados', () => {
    const months = ['2026-07', '2026-08', '2026-09'];
    const borderline = months.map((month) => ({ month, levels: [level({ cv_index: 0.7951 })] }));
    expect(trendAlerts(borderline, SETTINGS)[0]!.trend!.indices).toEqual(['ICV']);
    expect(trendAlerts(borderline, { index_threshold: 0.81, consecutive_months: 3 })).toEqual([]);
    expect(trendAlerts(borderline.slice(1), { index_threshold: 0.8, consecutive_months: 2 })).toHaveLength(1);
  });

  it('un indice sin limite (CVp vacio) no forma tendencia', () => {
    const months = ['2026-07', '2026-08', '2026-09'].map((month) => ({ month, levels: [level({ cv_index: null })] }));
    expect(trendAlerts(months, SETTINGS)).toEqual([]);
  });
});
