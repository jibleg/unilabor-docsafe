import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeAnalyte,
  computeLevel,
  roundSigma,
  sigmaLabel,
  westgardFor,
  type LimitValues,
  type WestgardTier,
} from './performance-calc';

/** Tabla del ANA-PRC-003 p. 53, igual a la version inicial que siembra 20261211_03. */
const P53: Record<2 | 3, WestgardTier[]> = {
  2: [
    { min_sigma: 6, rules: '13s', n: 2, r: 1 },
    { min_sigma: 5, rules: '13s / 22s / R4s', n: 2, r: 1 },
    { min_sigma: 4, rules: '13s / 22s / R4s / 41s', n: 4, r: 1 },
    { min_sigma: null, rules: '13s / 22s / R4s / 41s / 8x', n: 4, r: 2 },
  ],
  3: [
    { min_sigma: 6, rules: '13s', n: 3, r: 1 },
    { min_sigma: 5, rules: '13s / 2de32s / R4s', n: 3, r: 1 },
    { min_sigma: 4, rules: '13s / 2de32s / R4s / 31s', n: 3, r: 1 },
    { min_sigma: null, rules: '13s / 2de32s / R4s / 31s / 6x', n: 6, r: 1 },
  ],
};

/** Datos por nivel del ANA-REG-053 en uso (CIDE, Quimica Clinica, jun-oct 2026). */
interface FixtureRow {
  analyte: string;
  level: number;
  cv: number;
  cvp: number;
  mean: number;
  group: number;
  sp: number;
  etp: number;
}
const fixture = JSON.parse(
  readFileSync(join(__dirname, '__fixtures__', 'ana-reg-053-cide-jun-oct-2026.json'), 'utf8'),
) as Record<string, FixtureRow[]>;

const evaluate = (month: string, analyte: string) => {
  const rows = fixture[month]!.filter((row) => row.analyte === analyte);
  const limits: LimitValues = { allowable_cv: rows[0]!.cvp, allowable_bias: rows[0]!.sp, allowable_te: rows[0]!.etp };
  return computeAnalyte(
    rows.map((row) => ({ level: row.level, cv: row.cv, mean: row.mean, group_mean: row.group })),
    limits,
    P53[2],
  );
};

describe('computeAnalyte contra el anexo «Sigma unificado corregido»', () => {
  const expected: Array<[string, string, number]> = [
    ['JUNIO', 'GLUCOSA', 6.48],
    ['JUNIO', 'UREA', 12.27],
    ['JUNIO', 'CREATININA', 5.09],
    ['JUNIO', 'ÁCIDO ÚRICO', 10.14],
    ['JUNIO', 'COLESTEROL', 4.69],
    ['JUNIO', 'COLESTEROL HDL', 5.51],
    ['JUNIO', 'TRIGLICERIDOS', 12.36],
    ['JULIO', 'GLUCOSA', 5.02],
    ['JULIO', 'UREA', 11.13],
    ['JULIO', 'CREATININA', 4.76],
    ['JULIO', 'ÁCIDO ÚRICO', 14.45],
    ['JULIO', 'COLESTEROL', 4.65],
    ['JULIO', 'COLESTEROL HDL', 7.66],
    ['JULIO', 'TRIGLICERIDOS', 12.62],
    ['AGOSTO', 'ÁCIDO ÚRICO', 17.62],
    ['OCTUBRE', 'TRIGLICERIDOS', 21.55],
  ];

  it('el fixture trae los 7 analitos de cada mes', () => {
    for (const rows of Object.values(fixture)) expect(rows).toHaveLength(14);
    expect(new Set(fixture.JUNIO!.map((row) => row.analyte))).toEqual(new Set(expected.slice(0, 7).map(([, a]) => a)));
  });

  it.each(expected)('%s %s: sigma unificado %d', (month, analyte, sigma) => {
    expect(evaluate(month, analyte).unified.sigma).toBeCloseTo(sigma, 2);
  });
});

describe('casos señalados en la revision', () => {
  it('glucosa N2 de octubre: sesgo -3.41 % e indice 0.97, aun aprobado', () => {
    const level2 = evaluate('OCTUBRE', 'GLUCOSA').levels[1]!;
    expect(level2.bias).toBeCloseTo(-3.41, 2);
    expect(level2.bias_index).toBeCloseTo(0.97, 2);
    expect(level2.bias_conclusion).toBe('A');
  });

  it('HDL de octubre: N2 con sigma 3.58 genera alerta aunque el unificado (4.16) apruebe', () => {
    const hdl = evaluate('OCTUBRE', 'COLESTEROL HDL');
    expect(hdl.levels[1]!.sigma).toBeCloseTo(3.58, 2);
    expect(hdl.unified.sigma).toBeCloseTo(4.16, 2);
    expect(hdl.verdict).toBe('A');
    expect(hdl.westgard.rules).toBe('13s / 22s / R4s / 41s');
    expect(hdl.alerts.map((alert) => alert.code)).toEqual(['LEVEL_SIGMA_BELOW_4']);
    expect(hdl.alerts[0]!.westgard).toEqual({ rules: '13s / 22s / R4s / 41s / 8x', n: 4, r: 2 });
    expect(hdl.alerts[0]!.message).toContain('regla del unificado');
  });

  it('las diferencias del Excel corregido: el sistema elige la regla de la p. 53', () => {
    expect(evaluate('JULIO', 'CREATININA').westgard).toEqual({ rules: '13s / 22s / R4s / 41s', n: 4, r: 1 });
    expect(evaluate('JULIO', 'COLESTEROL').westgard.rules).toBe('13s / 22s / R4s / 41s');
    expect(evaluate('AGOSTO', 'COLESTEROL').westgard.rules).toBe('13s / 22s / R4s / 41s');
    expect(evaluate('SEPTIEMBRE', 'GLUCOSA').westgard).toEqual({ rules: '13s / 22s / R4s', n: 2, r: 1 });
    expect(evaluate('OCTUBRE', 'COLESTEROL HDL').westgard.rules).toBe('13s / 22s / R4s / 41s');
  });
});

describe('reglas y dictamen', () => {
  it('Westgard por sigma con 2 y 3 niveles', () => {
    expect(westgardFor(6, P53[2])).toEqual({ rules: '13s', n: 2, r: 1 });
    expect(westgardFor(3.9, P53[2])).toEqual({ rules: '13s / 22s / R4s / 41s / 8x', n: 4, r: 2 });
    expect(westgardFor(4, P53[3])).toEqual({ rules: '13s / 2de32s / R4s / 31s', n: 3, r: 1 });
    expect(westgardFor(2, P53[3])).toEqual({ rules: '13s / 2de32s / R4s / 31s / 6x', n: 6, r: 1 });
    expect(westgardFor(-1.5, P53[2]).rules).toBe('13s / 22s / R4s / 41s / 8x');
  });

  it('los umbrales se comparan con sigma a 2 decimales', () => {
    expect(roundSigma(5.996)).toBe(6);
    expect(roundSigma(5.994)).toBe(5.99);
    expect(westgardFor(5.996, P53[2]).rules).toBe('13s');
    expect(westgardFor(5.994, P53[2]).rules).toBe('13s / 22s / R4s');
    expect(westgardFor(3.996, P53[2]).rules).toBe('13s / 22s / R4s / 41s');
    expect(sigmaLabel(4.004)).toBe('Pobre');
    expect(sigmaLabel(4.006)).toBe('Bueno');
  });

  it('la tabla de la version manda (no la del codigo)', () => {
    const strict: WestgardTier[] = [
      { min_sigma: 6, rules: '13s / 22s', n: 2, r: 1 },
      { min_sigma: null, rules: '12s', n: 2, r: 1 },
    ];
    expect(westgardFor(6.5, strict).rules).toBe('13s / 22s');
    expect(westgardFor(5.5, strict).rules).toBe('12s');
  });

  it('sigma menor a 4 no reprueba si los indices cumplen', () => {
    const result = computeAnalyte(
      [
        { level: 1, cv: 3, mean: 100, group_mean: 100 },
        { level: 2, cv: 3, mean: 100, group_mean: 100 },
      ],
      { allowable_cv: 4, allowable_bias: 5, allowable_te: 10 },
      P53[2],
    );
    expect(result.unified.sigma).toBeCloseTo(3.33, 2);
    expect(result.verdict).toBe('A');
    expect(result.alerts.some((alert) => alert.code === 'SIGMA_BELOW_4')).toBe(true);
  });

  it('un indice unificado mayor a 1 reprueba; sin CV/sesgo permitido no hay indice', () => {
    const level = computeLevel({ level: 1, cv: 5, mean: 110, group_mean: 100 }, { allowable_cv: null, allowable_bias: null, allowable_te: 12 });
    expect(level.cv_index).toBeNull();
    expect(level.bias_conclusion).toBeNull();
    expect(level.te).toBeCloseTo(18.25, 2);
    expect(level.te_conclusion).toBe('R');
  });
});
