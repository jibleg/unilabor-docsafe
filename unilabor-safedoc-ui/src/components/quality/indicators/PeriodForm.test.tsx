import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as service from '../../../api/service.api-quality-indicators';
import type { CaptureItem, PeriodItem, PeriodResult } from '../../../api/service.api-quality-indicators';
import { amountsError, initialPeriod, parseAmount, periodLabel, previewLight, previewValue, valueText } from './indicatorFormat';
import { PeriodForm } from './PeriodForm';

vi.mock('../../../api/service.api-quality-indicators', async (original) => ({ ...(await original<object>()), saveIndicatorResult: vi.fn() }));
const save = vi.mocked(service.saveIndicatorResult);

const result: PeriodResult = { numerator: 26, denominator: 865, value: 3, notes: null, version: 1, updated_at: '2026-10-05T16:00:00Z', updated_by_name: 'Ana Uno' };
const period = (changes: Partial<PeriodItem> = {}): PeriodItem => ({
  period: '2026-09', state: 'OPEN', in_progress: false, due_date: null, target: 3, light: null, compliance: null, result: null, unlock: null, ...changes,
});
const item = (periods: PeriodItem[], changes: Partial<CaptureItem> = {}) =>
  ({
    branch_indicator_id: 7, frequency: 'MONTHLY', kind: 'PERCENT', direction: 'LOWER', unit: '%', yellow_from: 80, can_capture: true, default_denominator: null,
    numerator_label: 'Dobles piquetes', denominator_label: 'Pacientes', periods, responsibles: [], warnings: [], ...changes,
  }) as CaptureItem;

const show = (shown: PeriodItem, changes: Partial<CaptureItem> = {}, canUnlock = false) =>
  render(
    <PeriodForm item={item([shown], changes)} period={shown} canUnlock={canUnlock} onSaved={vi.fn()} onDirtyChange={vi.fn()} onHistory={vi.fn()} onUnlock={vi.fn()} onEndUnlock={vi.fn()} />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  save.mockResolvedValue(item([period()]));
});

describe('reglas de presentación', () => {
  it('compara con la meta el resultado redondeado a un decimal', () => {
    const value = previewValue('PERCENT', 'LOWER', 26, 865); // 3.0058 %
    expect(value).toBe(3);
    expect(previewLight('LOWER', value, 3, 80)).toBe('GREEN');
    expect(previewLight('HIGHER', 80, 95, 80)).toBe('YELLOW');
    expect(previewLight('HIGHER', 60, 95, 80)).toBe('RED');
  });

  it('un mes sin casos vale 0 cuando menor es mejor y no se evalúa cuando mayor es mejor', () => {
    expect(previewValue('AVERAGE', 'LOWER', 0, 0)).toBe(0);
    expect(previewValue('PERCENT', 'HIGHER', 0, 0)).toBeNull();
  });

  it('valida lo escrito', () => {
    expect(parseAmount('1,066')).toBe(1066);
    expect(parseAmount('-3')).toBeNull();
    expect(amountsError({ kind: 'PERCENT' }, 10, 5)).toMatch(/mayor que el denominador/);
    expect(amountsError({ kind: 'COUNT' }, 4, null)).toBeNull();
  });

  it('nombra periodos y resultados como la ficha', () => {
    expect(periodLabel('QUARTERLY', '2026-07')).toBe('T3 · jul–sep');
    expect(periodLabel('ANNUAL', '2026-01')).toBe('Año 2026');
    expect(valueText('AVERAGE', 'días', 6)).toBe('6.0 días');
  });

  it('abre en el pendiente más antiguo', () => {
    expect(initialPeriod(item([period({ period: '2026-08', result }), period({ period: '2026-09' }), period({ period: '2026-10' })]))).toBe('2026-09');
  });
});

describe('PeriodForm', () => {
  it('calcula al escribir y guarda la captura', async () => {
    show(period());
    await userEvent.type(screen.getByLabelText('Dobles piquetes'), '26');
    await userEvent.type(screen.getByLabelText('Pacientes'), '865');
    expect(screen.getByRole('status')).toHaveTextContent('3.0 %');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(save).toHaveBeenCalledExactlyOnceWith({ branch_indicator_id: 7, period: '2026-09', numerator: 26, denominator: 865, notes: null, reason: null, version: null });
  });

  it('corregir exige el motivo', async () => {
    show(period({ result }));
    const numerator = screen.getByLabelText('Dobles piquetes');
    await userEvent.clear(numerator);
    await userEvent.type(numerator, '35');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(save).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Motivo de la corrección'), 'Se contó mal');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ numerator: 35, reason: 'Se contó mal', version: 1 }));
  });

  it('fuera de plazo no se captura y solo el administrador del sistema autoriza', () => {
    const closed = period({ state: 'CLOSED', due_date: '2026-10-10' });
    const { unmount } = show(closed);
    expect(screen.getByLabelText('Dobles piquetes')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Guardar|Autorizar/ })).not.toBeInTheDocument();
    unmount();
    show(closed, { can_capture: false }, true);
    expect(screen.getByRole('button', { name: 'Autorizar captura' })).toBeInTheDocument();
  });

  it('usa el denominador por defecto de la ficha', () => {
    show(period(), { default_denominator: 58 });
    expect(screen.getByLabelText('Pacientes')).toHaveValue('58');
  });
});
