import { describe, expect, it } from 'vitest';
import type { DashboardAnalyte, DashboardCell } from '../../../api/service.api-analytical';
import { cellIndicators, cellRule, detailMonths, emptyReason, labelSpot, levelOf, maxSd, niceTicks, previousEvaluated, sdReading, spreadLabels } from './analyteYearModel';

const cell = {
  cv: 1,
  bias: 1,
  sigma: 4,
  allowable_te: 5,
  allowable_bias: 2,
  allowable_cv: 1.5,
  westgard: '13s / 22s (N3 R1)',
  levels: [
    { level: 1, cv: 2, bias: -3, sigma: 1, mean: 80, sd: 1.6 },
    { level: 2, cv: 1, bias: 1, sigma: 4, mean: 100, sd: 1 },
  ],
} as unknown as DashboardCell;

const YEAR = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);
const analyte = (patch: object) => ({ months: {}, partial_months: [], no_data_months: {}, ...patch }) as unknown as DashboardAnalyte;

describe('meses del detalle', () => {
  it('recorta los extremos vacíos y conserva los huecos', () => {
    const a = analyte({ months: { '2026-06': cell, '2026-08': cell } });
    expect(detailMonths(a, YEAR)).toEqual(['2026-06', '2026-07', '2026-08']);
    expect(detailMonths(analyte({}), YEAR)).toEqual([]);
  });

  it('incluye los meses sin datos o incompletos de los extremos', () => {
    const a = analyte({ months: { '2026-06': cell }, partial_months: ['2026-07'], no_data_months: { '2026-05': { reason_label: 'x', explanation: 'y' } } });
    expect(detailMonths(a, YEAR)).toEqual(['2026-05', '2026-06', '2026-07']);
  });

  it('dice por qué un mes está vacío', () => {
    const a = analyte({ partial_months: ['2026-07'], no_data_months: { '2026-05': { reason_label: 'Equipo fuera de servicio', explanation: 'Falla' } } });
    expect(emptyReason(a, '2026-05')).toEqual({ title: 'Sin datos · Equipo fuera de servicio', detail: 'Falla' });
    expect(emptyReason(a, '2026-07').title).toBe('Captura incompleta');
    expect(emptyReason(a, '2026-09').title).toBe('Sin capturar');
  });

  it('compara con el último mes evaluado, saltando los vacíos', () => {
    const a = analyte({ months: { '2026-08': cell, '2026-06': cell, '2026-11': cell } });
    expect(previousEvaluated(a, '2026-11')).toBe('2026-08');
    expect(previousEvaluated(a, '2026-06')).toBeNull();
  });
});

describe('indicadores de la celda', () => {
  it('rehace el error total y las conclusiones por nivel', () => {
    const { levels, unified } = cellIndicators(cell);
    expect(levels[0]).toMatchObject({ level: 1, cv_conclusion: 'R', bias_conclusion: 'R', te_conclusion: 'R' });
    expect(levels[0]!.te).toBeCloseTo(6.3);
    expect(unified).toMatchObject({ cv_conclusion: 'A', bias_conclusion: 'A', te_conclusion: 'A' });
  });

  it('sin CV o sesgo permitido no concluye', () => {
    const { unified } = cellIndicators({ ...cell, allowable_cv: null, allowable_bias: null });
    expect(unified.cv_conclusion).toBeNull();
    expect(unified.bias_conclusion).toBeNull();
  });

  it('la DE máxima sale del CV permitido', () => {
    const level = levelOf(cell, 1)!;
    expect(maxSd(cell, level)).toBeCloseTo(1.2);
    expect(maxSd({ ...cell, allowable_cv: null }, level)).toBeNull();
  });

  it('escribe la regla como en Resultados', () => {
    expect(cellRule(cell)).toBe('13s / 22s · N3 R1');
  });
});

describe('escala', () => {
  it('usa marcas redondas', () => {
    expect(niceTicks(2.3, 6.4)).toEqual([4, 6]);
    expect(niceTicks(-1.9, 1.9)).toEqual([-1, 0, 1]);
    expect(niceTicks(0, 0.62)).toEqual([0, 0.2, 0.4, 0.6]);
    expect(niceTicks(5, 5)).toEqual([5]);
  });

  it('la cifra no tapa los otros puntos del mes', () => {
    expect(labelSpot(50, [80, 10])).toBe('above');
    expect(labelSpot(50, [35])).toBe('below');
    expect(labelSpot(50, [35, 66])).toBe('right');
    expect(labelSpot(50, [35, 55, 66])).toBe('above');
  });

  it('separa etiquetas encimadas sin cambiar su orden ni salirse', () => {
    expect(spreadLabels([50, 52, 10], 12)).toEqual([50, 62, 10]);
    expect(spreadLabels([98, 99], 12, 100)).toEqual([88, 100]);
  });
});

describe('lectura de la DE por nivel', () => {
  const months = YEAR.slice(0, 5);
  const all = analyte({ months: Object.fromEntries(months.map((m) => [m, cell])) });

  it('dice si el nivel se mantuvo dentro de lo permitido', () => {
    expect(sdReading(all, months, 2)).toBe('Dentro de lo permitido en los 5 meses evaluados.');
    expect(sdReading(all, months.slice(0, 1), 2)).toBe('Dentro de lo permitido en el mes evaluado.');
  });

  it('nombra los meses que lo rebasan, o los cuenta si son muchos', () => {
    expect(sdReading(all, months.slice(0, 2), 1)).toBe('Rebasó lo permitido en ene y feb.');
    expect(sdReading(all, months, 1)).toBe('Rebasó lo permitido en 5 de 5 meses.');
  });

  it('sin CV permitido no afirma que cumple', () => {
    const free = analyte({ months: { '2026-01': { ...cell, allowable_cv: null } } });
    expect(sdReading(free, ['2026-01'], 1)).toBe('Variación de este nivel en cada mes.');
  });
});
