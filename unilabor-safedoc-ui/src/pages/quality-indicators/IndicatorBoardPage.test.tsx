import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as service from '../../api/service.api-quality-indicators';
import type { BoardItem, Light, PeriodItem } from '../../api/service.api-quality-indicators';
import { cellText, gapText, goalGap, spanOf } from '../../components/quality/indicators/boardModel';
import IndicatorBoardPage from './IndicatorBoardPage';

vi.mock('../../api/service.api-quality-indicators', async (original) => ({
  ...(await original<object>()), listIndicatorBoardBranches: vi.fn(), getIndicatorBoard: vi.fn(), getIndicatorSheetUrl: vi.fn(),
}));
const api = vi.mocked(service);

const period = (month: number, value: number | null, light: Light | null = null): PeriodItem => ({
  period: `2026-${String(month).padStart(2, '0')}`, state: 'OPEN', in_progress: false, due_date: null, target: 95, light, compliance: null, unlock: null,
  result: value === null ? null : { numerator: value, denominator: 100, value, notes: 'Con sesgo', version: 1, updated_at: '', updated_by_name: null },
});
const item = (id: number, name: string, light: Light | null): BoardItem =>
  ({
    branch_indicator_id: id, number: id, name, process: 'Global', frequency: 'QUARTERLY', kind: 'PERCENT', direction: 'HIGHER', unit: '%', responsibles: [],
    periods: [1, 4, 7, 10].map((month) => period(month, month === 1 && light ? 80 : null, light)),
    accumulated: light && { numerator: 80, denominator: 100, value: 80, target: 95, light, compliance: 84 },
  }) as unknown as BoardItem;

beforeEach(() => {
  vi.clearAllMocks();
  api.listIndicatorBoardBranches.mockResolvedValue([{ id: 3, name: 'UNILABOR CENTRO' }] as never);
  api.getIndicatorBoard.mockResolvedValue([item(1, 'Satisfacción', 'GREEN'), item(2, 'Acciones cerradas', 'RED'), item(3, 'Entregas', null)]);
  api.getIndicatorSheetUrl.mockResolvedValue('blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(window, 'open').mockReturnValue(null);
});

describe('IndicatorBoardPage', () => {
  it('cuenta por resultado del año y filtra al elegir un total', async () => {
    render(<IndicatorBoardPage />);
    const missed = await screen.findByRole('button', { name: /1\s*No cumplen/ });
    expect(screen.getByRole('button', { name: /0\s*Cerca de la meta/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'TABLA' }));
    await userEvent.click(missed);
    const table = screen.getByRole('table');
    expect(within(table).getByText('Acciones cerradas')).toBeInTheDocument();
    expect(within(table).queryByText('Satisfacción')).not.toBeInTheDocument();
    await userEvent.click(missed);
    expect(within(table).getByText('Satisfacción')).toBeInTheDocument();
  });

  it('lista los indicadores y muestra una sola gráfica, la del elegido', async () => {
    render(<IndicatorBoardPage />);
    const list = within(await screen.findByRole('navigation', { name: 'Indicadores' }));
    expect(list.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: 'Satisfacción' })).toBeInTheDocument();
    await userEvent.click(list.getByRole('button', { name: /Acciones cerradas/ }));
    expect(screen.getByRole('heading', { name: 'Acciones cerradas' })).toBeInTheDocument();
    expect(screen.getAllByRole('img').map((chart) => chart.getAttribute('aria-label'))).toEqual(['T1 · ene–mar: 80.0 %, meta ≥ 95 %. Meta no cumplida']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('un clic en la gráfica abre el detalle', async () => {
    render(<IndicatorBoardPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Todas las fichas' }));
    expect(api.getIndicatorSheetUrl).toHaveBeenLastCalledWith(3, new Date().getFullYear(), undefined);
    await userEvent.click(screen.getByRole('button', { name: /Acciones cerradas/ }));
    await userEvent.click(screen.getByRole('img'));
    const drawer = within(await screen.findByRole('dialog', { name: '2. Acciones cerradas' }));
    expect(drawer.getByText('Con sesgo')).toBeInTheDocument();
    await userEvent.click(drawer.getByRole('button', { name: 'Ficha PDF' }));
    expect(api.getIndicatorSheetUrl).toHaveBeenLastCalledWith(3, new Date().getFullYear(), 2);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('sin datos lo dice en lugar de la gráfica y el detalle sigue disponible', async () => {
    render(<IndicatorBoardPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Entregas/ }));
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText(/Sin resultados capturados/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver detalle' }));
    expect(await screen.findByRole('dialog', { name: '3. Entregas' })).toBeInTheDocument();
  });

  it('al cambiar de unidad conserva el indicador elegido', async () => {
    api.listIndicatorBoardBranches.mockResolvedValue([{ id: 3, name: 'UNILABOR CENTRO' }, { id: 4, name: 'CIDE' }] as never);
    render(<IndicatorBoardPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Acciones cerradas/ }));
    api.getIndicatorBoard.mockResolvedValue([{ ...item(1, 'Satisfacción', 'GREEN'), branch_indicator_id: 11 }, { ...item(2, 'Acciones cerradas', 'GREEN'), branch_indicator_id: 12 }]);
    await userEvent.click(screen.getByRole('button', { name: 'CIDE' }));
    expect(await screen.findByRole('img', { name: /Meta cumplida/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Acciones cerradas' })).toBeInTheDocument();
  });

  it('en la tabla, el renglón abre la gráfica en grande y esta, el detalle', async () => {
    render(<IndicatorBoardPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'TABLA' }));
    await userEvent.click(within(screen.getByRole('table')).getByRole('button', { name: /Acciones cerradas/ }));
    const modal = await screen.findByRole('dialog', { name: '2. Acciones cerradas' });
    expect(within(modal).queryByText('Con sesgo')).not.toBeInTheDocument();
    await userEvent.click(within(modal).getByRole('img'));
    const drawer = screen.getAllByRole('dialog', { name: '2. Acciones cerradas' })[1]!;
    expect(within(drawer).getByText('Con sesgo')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.getAllByRole('dialog')).toEqual([modal]));
  });

  it('en la tabla, sin datos va directo al detalle', async () => {
    render(<IndicatorBoardPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'TABLA' }));
    await userEvent.click(within(screen.getByRole('table')).getByRole('button', { name: /Entregas/ }));
    expect(within(screen.getByRole('dialog', { name: '3. Entregas' })).getByText(/Sin resultados capturados/)).toBeInTheDocument();
  });

  it('la distancia a la meta es positiva cuando es mejor, sea mínimo o máximo', () => {
    const higher = item(2, 'Acciones cerradas', 'RED');
    const lower = { ...higher, direction: 'LOWER' } as BoardItem;
    expect(goalGap(higher, higher.periods[0]!)).toBe(-15);
    expect(goalGap(lower, lower.periods[0]!)).toBe(15);
    expect(goalGap(higher, higher.periods[1]!)).toBeNull();
    expect([gapText(higher, -15), gapText(higher, 0.4), gapText(higher, 0)]).toEqual(['15 puntos peor que la meta', '0.4 puntos mejor que la meta', 'Justo en la meta']);
  });

  it('cada celda dice su periodo, resultado y estado', () => {
    const sample = item(2, 'Acciones cerradas', 'RED');
    expect(spanOf(sample)).toBe(3);
    expect(cellText(sample, sample.periods[0]!)).toBe('T1 · ene–mar: 80.0 %, meta ≥ 95 %. Meta no cumplida');
    expect(cellText(sample, sample.periods[1]!)).toBe('T2 · abr–jun: sin captura');
  });
});
