import { describe, expect, it } from 'vitest';
import type { WestgardTier } from '../../services/analytical/performance-calc';
import { evaluateMonth, loadHistory, sameRules } from './ana-reg-053-history';

/** Tabla del ANA-PRC-003 p. 53 para 2 niveles (version inicial sembrada por 20261211_03). */
const P53_TWO_LEVELS: WestgardTier[] = [
  { min_sigma: 6, rules: '13s', n: 2, r: 1 },
  { min_sigma: 5, rules: '13s / 22s / R4s', n: 2, r: 1 },
  { min_sigma: 4, rules: '13s / 22s / R4s / 41s', n: 4, r: 1 },
  { min_sigma: null, rules: '13s / 22s / R4s / 41s / 8x', n: 4, r: 2 },
];

const history = loadHistory();
const all = history.months.flatMap((month) => history.analytes.map((analyte) => evaluateMonth(month, analyte, P53_TWO_LEVELS)));

describe('historico ANA-REG-053 CIDE «Corregido» (jun-nov 2026)', () => {
  it('trae 7 analitos × 2 niveles × 6 meses', () => {
    expect(history.analytes).toHaveLength(7);
    expect(history.months.map((m) => m.month)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
    for (const month of history.months) expect(month.levels).toHaveLength(14);
  });

  it('los 42 sigmas unificados recalculados coinciden con los del Excel', () => {
    expect(all.filter((e) => !e.sigmaMatches).map((e) => `${e.month} ${e.analyte.name}`)).toEqual([]);
  });

  it('las reglas escritas a mano que no corresponden son exactamente las 6 detectadas', () => {
    expect(all.filter((e) => !e.rulesMatch).map((e) => `${e.month} ${e.analyte.name}`)).toEqual([
      '2026-07 Creatinina',
      '2026-07 Colesterol',
      '2026-08 Colesterol',
      '2026-09 Glucosa',
      '2026-10 Colesterol HDL',
      '2026-11 Creatinina',
    ]);
  });

  it('la nota del nivel dice que regla trae el Excel y cual corresponde', () => {
    const nov = all.find((e) => e.month === '2026-11' && e.analyte.name === 'Creatinina')!;
    expect(nov.note).toContain('Regla escrita en el Excel: «13S»');
    expect(nov.note).toContain('corresponde 13s / 22s / R4s (N2 R1)');
    const ok = all.find((e) => e.month === '2026-11' && e.analyte.name === 'Glucosa')!;
    expect(ok.note).not.toContain('Regla escrita');
  });

  it('mayusculas y espacios no cuentan como diferencia de regla', () => {
    expect(sameRules('13S / 22S / R4S', '13s / 22s / R4s')).toBe(true);
    expect(sameRules('13S / 22S / R4S / 81s', '13s / 22s / R4s / 41s')).toBe(false);
    expect(sameRules('13S / 2-32S / R4S', '13s / 2de32s / R4s')).toBe(true);
    expect(sameRules('13S / 22S / R4S / 31S', '13s / 2de32s / R4s / 31s')).toBe(false);
  });
});
