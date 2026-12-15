import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMonthResults, type DashboardAnalyte } from '../../../api/service.api-analytical';
import { AnalyteYearDetail } from './AnalyteYearDetail';

vi.mock('../../../api/service.api-analytical', async (original) => ({ ...(await original<object>()), getMonthResults: vi.fn() }));

const level = (n: number) => ({ level: n, sigma: 4, bias: 0.5, cv: 0.5, te_index: 0.5, conclusion: 'A', mean: 80, group_mean: 79, sd: 0.4, mean_source: 'PEER_MONTH', group_n: null, lot: null });
const cell = {
  verdict: 'A', sigma: 3.5, sigma_label: 'Pobre', bias: 0.6, cv: 0.5, te: 1.4, cv_index: 0.8, bias_index: 0.4, te_index: 0.6,
  allowable_te: 2.5, allowable_bias: 1.5, allowable_cv: 0.6, westgard: '13s (N6 R1)', levels: [level(1), level(2)],
  alerts: ['Sigma unificado 3.50, menor a 4.'], alert_codes: ['SIGMA_BELOW_4'], followups: { open: 1, closed: 0, nonconformities: 0, nonconformities_open: 0 },
};
const analyte = {
  branch_analyte_id: 7, analyte_name: 'VCM', area_name: 'Hematología', measurement_unit: 'fL', level_count: 2, is_active: true,
  months: { '2026-06': cell, '2026-08': cell }, partial_months: [], no_data_months: { '2026-07': { reason_label: 'Equipo fuera de servicio', explanation: 'Faltó una pieza' } },
} as unknown as DashboardAnalyte;

const setup = (tab: string | null = null, shown = analyte) => {
  const onOpenMonth = vi.fn();
  render(<AnalyteYearDetail branchId={2} analyte={shown} months={['2026-06', '2026-07', '2026-08']} tab={tab} onSelectTab={vi.fn()} onOpenFollowups={vi.fn()} onOpenMonth={onOpenMonth} onChanged={vi.fn()} />);
  return onOpenMonth;
};
const pressMonth = (chart: RegExp, month: RegExp) =>
  userEvent.click(within(screen.getByRole('group', { name: chart })).getByRole('button', { name: month }));

describe('detalle del mes desde las gráficas', () => {
  // Aunque falle el complemento, la ficha abre con lo que el tablero ya tiene.
  beforeEach(() => void vi.mocked(getMonthResults).mockReset().mockRejectedValue(new Error('sin red')));

  it.each([
    ['sigma', /^Sigma por mes/, 'Sigma por nivel'],
    ['bias', /^Sesgo por nivel/, 'Sesgo por nivel'],
    ['sd', /^Desviación estándar del nivel 2/, 'Desviación estándar (fL)'],
    ['distance', /^Distancia a la media/, 'Distancia a la media del grupo'],
  ])('en la pestaña %s, la gráfica abre su explicación', async (tab, chart, heading) => {
    setup(tab);
    await pressMonth(chart, /^Ago/);
    const drawer = screen.getByRole('dialog', { name: 'VCM · ago 2026' });
    expect(within(drawer).getByRole('heading', { name: heading })).toBeInTheDocument();
    expect(within(drawer).getByText('Sigma unificado 3.50, menor a 4.')).toBeInTheDocument();
  });

  it('la tabla abre el detalle y «Ver en Resultados» conserva la navegación', async () => {
    const onOpenMonth = setup('table');
    await userEvent.click(screen.getByRole('row', { name: /^Jun/ }));
    expect(onOpenMonth).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /Ver en Resultados/ }));
    expect(onOpenMonth).toHaveBeenCalledWith('2026-06');
  });

  it('un mes sin datos explica el motivo', async () => {
    setup('bias');
    await pressMonth(/^Sesgo por nivel/, /^Jul/);
    expect(screen.getByText('Faltó una pieza')).toBeInTheDocument();
  });

  it('Escape cierra y devuelve el foco al mes', async () => {
    setup();
    await pressMonth(/^Sigma por mes/, /^Jun/);
    await userEvent.keyboard('{Escape}');
    expect(within(screen.getByRole('group', { name: /^Sigma por mes/ })).getByRole('button', { name: /^Jun/ })).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('sin meses evaluados no ofrece pestañas de gráficas', () => {
    setup(null, { ...analyte, months: {} });
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Jul' })).toBeInTheDocument();
  });
});
