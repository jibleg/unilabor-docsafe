import { describe, expect, it } from 'vitest';
import { createIndicatorSchema, setBranchIndicatorsSchema } from '../../schemas/quality-indicators.schema';
import { amountsError, computeValue, evaluate, isPeriodStart, periodName, periodsOfYear, periodStatus, reconcileQuarter, targetFor } from './rules';

const light = (direction: 'HIGHER' | 'LOWER', num: number, den: number, target: number) =>
  evaluate(direction, computeValue('PERCENT', direction, num, den), target, 90).light;

describe('resultado y semáforo', () => {
  it('compara la meta con el resultado redondeado a un decimal (datos reales de 2026)', () => {
    expect(computeValue('PERCENT', 'LOWER', 26, 865)).toBe(3); // 3.006 %
    expect(light('LOWER', 26, 865, 3)).toBe('GREEN');
    expect(light('LOWER', 47, 1557, 3)).toBe('GREEN'); // 3.02 %
    expect(light('HIGHER', 46, 58, 90)).toBe('RED'); // 79.3 %
    expect(light('HIGHER', 53, 58, 90)).toBe('GREEN');
    expect(light('HIGHER', 85, 100, 90)).toBe('YELLOW');
    expect(light('HIGHER', 4, 15, 95)).toBe('RED');
  });

  it('con meta cero cualquier caso es rojo', () => {
    expect(light('LOWER', 0, 2606, 0)).toBe('GREEN');
    expect(light('LOWER', 5, 2606, 0)).toBe('RED');
  });

  it('un mes sin quejas vale 0 y cumple; sin casos, un indicador de «mayor es mejor» no se evalúa', () => {
    expect(computeValue('AVERAGE', 'LOWER', 0, 0)).toBe(0);
    expect(evaluate('LOWER', 0, 10, 90).light).toBe('GREEN');
    expect(computeValue('PERCENT', 'HIGHER', 0, 0)).toBeNull();
    expect(evaluate('HIGHER', null, 95, 90).light).toBeNull();
  });

  it('promedio y conteo', () => {
    expect(computeValue('AVERAGE', 'LOWER', 12, 2)).toBe(6);
    expect(evaluate('LOWER', 25, 10, 90)).toEqual({ light: 'RED', compliance: 40 });
    expect(computeValue('COUNT', 'HIGHER', 4, null)).toBe(4);
  });

  it('el límite del amarillo es configurable', () => {
    expect(evaluate('HIGHER', 80, 100, 90).light).toBe('RED');
    expect(evaluate('HIGHER', 80, 100, 75).light).toBe('YELLOW');
  });
});

describe('amountsError', () => {
  it('rechaza números imposibles', () => {
    expect(amountsError('PERCENT', 60, 58)).toMatch(/mayor/);
    expect(amountsError('PERCENT', 1.5, 58)).toMatch(/entero/);
    expect(amountsError('PERCENT', 1, null)).toMatch(/denominador/);
    expect(amountsError('AVERAGE', 12, 0)).toMatch(/cero/);
    expect(amountsError('COUNT', 4, 3)).toMatch(/no lleva/);
    expect(amountsError('AVERAGE', 25.5, 1)).toBeNull();
    expect(amountsError('AVERAGE', 0, 0)).toBeNull();
  });
});

describe('periodos', () => {
  const rule = { frequency: 'MONTHLY' as const, allow_progress: false, due_days: 5, start_month: '2026-01' };
  const at = (iso: string) => new Date(`${iso}-06:00`);

  it('identifica mes, trimestre y año por su primer mes', () => {
    expect(periodsOfYear('QUARTERLY', 2026)).toEqual(['2026-01', '2026-04', '2026-07', '2026-10']);
    expect(periodsOfYear('ANNUAL', 2026)).toEqual(['2026-01']);
    expect(isPeriodStart('QUARTERLY', '2026-05')).toBe(false);
    expect(periodName('QUARTERLY', '2026-07')).toBe('tercer trimestre 2026');
  });

  it('el plazo son días completos después del fin del periodo, en hora de México', () => {
    expect(periodStatus(rule, '2026-11', false, at('2026-11-30T23:59:00')).state).toBe('FUTURE');
    expect(periodStatus(rule, '2026-11', false, at('2026-12-01T00:00:00')).state).toBe('OPEN');
    expect(periodStatus(rule, '2026-11', false, at('2026-12-05T23:59:00'))).toEqual({ state: 'OPEN', in_progress: false, due_date: '2026-12-05' });
    expect(periodStatus(rule, '2026-11', false, at('2026-12-06T00:00:00')).state).toBe('CLOSED');
    expect(periodStatus(rule, '2026-11', true, at('2026-12-20T00:00:00')).state).toBe('OPEN');
    expect(periodStatus({ ...rule, due_days: null }, '2026-01', false, at('2026-12-20T00:00:00')).state).toBe('OPEN');
  });

  it('el anual con avance se captura durante el año; una autorización no abre un periodo futuro', () => {
    const annual = { ...rule, frequency: 'ANNUAL' as const, allow_progress: true };
    expect(periodStatus(annual, '2026-01', false, at('2026-06-15T10:00:00'))).toMatchObject({ state: 'OPEN', in_progress: true });
    expect(periodStatus({ ...annual, allow_progress: false }, '2026-01', true, at('2026-06-15T10:00:00')).state).toBe('FUTURE');
  });

  it('no pide periodos anteriores al inicio de la medición', () => {
    const late = { ...rule, start_month: '2026-06' };
    expect(periodStatus(late, '2026-05', false, at('2026-12-15T10:00:00')).state).toBe('BEFORE_START');
    expect(periodStatus({ ...late, frequency: 'QUARTERLY' }, '2026-04', false, at('2026-07-02T10:00:00')).state).toBe('OPEN');
  });
});

describe('targetFor', () => {
  it('una meta nueva no altera los periodos anteriores', () => {
    const targets = [{ target: 3, valid_from: '2026-01' }, { target: 2, valid_from: '2026-08' }];
    expect(targetFor(targets, 'MONTHLY', '2026-07')).toBe(3);
    expect(targetFor(targets, 'MONTHLY', '2026-08')).toBe(2);
    expect(targetFor(targets, 'QUARTERLY', '2026-07')).toBe(2);
    expect(targetFor(targets, 'MONTHLY', '2025-12')).toBeNull();
  });
});

describe('reconcileQuarter', () => {
  const names = { quarterly: '% de quejas formales', monthly: 'Tiempo promedio', subject: 'quejas' };
  it('avisa cuando el trimestre no coincide con sus meses y dice cuáles faltan', () => {
    const months = new Map([['2026-07', 1], ['2026-08', 1], ['2026-09', 1]]);
    expect(reconcileQuarter('2026-07', 5, months, names)).toBe('Tercer trimestre 2026: 5 quejas en «% de quejas formales» y 3 en «Tiempo promedio».');
    expect(reconcileQuarter('2026-07', 3, months, names)).toBeNull();
    expect(reconcileQuarter('2026-07', null, months, names)).toBeNull();
    expect(reconcileQuarter('2026-10', 2, new Map([['2026-10', 1]]), names)).toMatch(/Falta capturar noviembre, diciembre\./);
  });
});

describe('esquemas', () => {
  const base = {
    number: 15, name: 'X', process: 'Examen', objective: 'X', formula: 'X', direction: 'HIGHER', frequency: 'MONTHLY', kind: 'COUNT', unit: '',
    responsible_label: 'X', data_source: 'X', capture_notes: '', numerator_label: 'X', denominator_label: 'sobra', default_denominator: 5,
    yellow_from: 90, allow_progress: false, is_active: true, target: 3, valid_from: '2026-01',
  };
  it('un conteo no conserva denominador y un porcentaje lo exige', () => {
    expect(createIndicatorSchema.parse(base)).toMatchObject({ denominator_label: null, default_denominator: null });
    expect(createIndicatorSchema.safeParse({ ...base, kind: 'PERCENT', denominator_label: null }).success).toBe(false);
  });
  it('la configuración exige algún cambio; quitar el plazo cuenta como cambio', () => {
    expect(setBranchIndicatorsSchema.safeParse({ branch_id: 1, indicator_ids: [1] }).success).toBe(false);
    expect(setBranchIndicatorsSchema.safeParse({ branch_id: 1, indicator_ids: [1], due_days: null }).success).toBe(true);
  });
});
