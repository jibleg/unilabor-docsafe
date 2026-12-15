import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as service from '../../api/service.api-quality-indicators';
import type { BoardItem, Light, PeriodItem } from '../../api/service.api-quality-indicators';
import { cellText, spanOf } from '../../components/quality/indicators/boardModel';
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
    await userEvent.click(missed);
    const table = screen.getByRole('table');
    expect(within(table).getByText('Acciones cerradas')).toBeInTheDocument();
    expect(within(table).queryByText('Satisfacción')).not.toBeInTheDocument();
    await userEvent.click(missed);
    expect(within(table).getByText('Satisfacción')).toBeInTheDocument();
  });

  it('abre la ficha y genera su PDF, o el de todas', async () => {
    render(<IndicatorBoardPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Todas las fichas' }));
    expect(api.getIndicatorSheetUrl).toHaveBeenLastCalledWith(3, new Date().getFullYear(), undefined);
    await userEvent.click(within(screen.getByRole('table')).getByText('Acciones cerradas'));
    const dialog = await screen.findByRole('dialog', { name: '2. Acciones cerradas' });
    expect(within(dialog).getByText('Con sesgo')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ficha PDF' }));
    expect(api.getIndicatorSheetUrl).toHaveBeenLastCalledWith(3, new Date().getFullYear(), 2);
  });

  it('cada celda dice su periodo, resultado y estado', () => {
    const sample = item(2, 'Acciones cerradas', 'RED');
    expect(spanOf(sample)).toBe(3);
    expect(cellText(sample, sample.periods[0]!)).toBe('T1 · ene–mar: 80.0 %, meta ≥ 95 %. Meta no cumplida');
    expect(cellText(sample, sample.periods[1]!)).toBe('T2 · abr–jun: sin captura');
  });
});
