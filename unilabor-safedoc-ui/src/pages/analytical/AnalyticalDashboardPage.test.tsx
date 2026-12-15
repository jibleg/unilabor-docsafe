import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAnalyticalOverview, getAnnualDashboard, type AnalyticalOverview, type AnnualDashboard } from '../../api/service.api-analytical';
import AnalyticalDashboardPage from './AnalyticalDashboardPage';

vi.mock('../../api/service.api-analytical', async (original) => ({
  ...(await original<object>()),
  getAnalyticalOverview: vi.fn(),
  getAnnualDashboard: vi.fn(),
}));

const MONTHS = ['2026-10', '2026-11'];
const cell = (sigma: number, label: string) => ({
  verdict: 'A', sigma, sigma_label: label, bias: 0.6, cv: 0.5, te: 1.4, cv_index: 0.8, bias_index: 0.4, te_index: 0.6, allowable_te: 4,
  allowable_bias: 1.5, allowable_cv: 0.6, westgard: '13s (N6 R1)', levels: [], alerts: [], alert_codes: [],
  followups: { open: 0, closed: 0, nonconformities: 0, nonconformities_open: 0 },
});
const analyte = (id: number, name: string, area: string, sigma: number, label: string) => ({
  branch_analyte_id: id, analyte_name: name, area_name: area, measurement_unit: 'fL', level_count: 2, is_active: true,
  months: Object.fromEntries(MONTHS.map((m) => [m, cell(sigma, label)])), partial_months: [], no_data_months: {},
});
const byMonth = MONTHS.map((month) => ({ month, captured: 2, evaluated: 2, acceptable: 2, rejected: 0, closures: [] }));
const branch = { id: 2, name: 'CIDE' };
const ANALYTES = [analyte(32, 'VCM', 'Hematología', 3.5, 'Pobre'), analyte(40, 'Glucosa', 'Química clínica', 6.5, 'Excelente')];

const Probe = () => {
  const { search } = useLocation();
  const navigate = useNavigate();
  return <button type="button" data-testid="url" onClick={() => navigate(-1)}>{search}</button>;
};
const url = () => screen.getByTestId('url').textContent;
/** Atrás del navegador. */
const goBack = () => userEvent.click(screen.getByTestId('url'));
const setup = async (search: string, analytes = ANALYTES) => {
  vi.mocked(getAnalyticalOverview).mockResolvedValue({ year: 2026, months: MONTHS, branches: [{ branch, analytes, by_month: byMonth }] } as unknown as AnalyticalOverview);
  vi.mocked(getAnnualDashboard).mockResolvedValue({ year: 2026, branch, months: MONTHS, analytes, by_month: byMonth } as unknown as AnnualDashboard);
  render(
    <MemoryRouter initialEntries={['/analytical/dashboard', `/analytical/dashboard${search}`]}>
      <Probe />
      <AnalyticalDashboardPage />
    </MemoryRouter>,
  );
  await screen.findByRole('tablist', { name: 'Secciones del tablero' });
};
const tab = (name: string) => screen.getByRole('tab', { name });
const panel = () => within(screen.getByRole('tabpanel'));

describe('tablero de una sede en pestañas', () => {
  beforeEach(() => void vi.clearAllMocks());

  const BLOCKS: Record<string, RegExp> = {
    summary: /^Requieren atención/,
    areas: /^Comparativo por área/,
    method: /^Gráfica de decisión del método/,
    trend: /^Distribución de sigma por mes/,
    matrix: /^Matriz anual por analito/,
  };

  it.each(Object.keys(BLOCKS))('?tab=%s muestra solo su bloque', async (key) => {
    await setup(`?year=2026&branch=2&tab=${key}`);
    const headings = panel().getAllByRole('heading').map((h) => h.textContent ?? '');
    for (const [other, title] of Object.entries(BLOCKS)) expect(headings.some((h) => title.test(h))).toBe(other === key);
  });

  it.each(['', '&tab=otra'])('sin pestaña válida («%s») abre Resumen con sus tarjetas', async (extra) => {
    await setup(`?year=2026&branch=2${extra}`);
    expect(tab('Resumen')).toHaveAttribute('aria-selected', 'true');
    expect(panel().getByText('Registros firmados')).toBeInTheDocument();
  });

  it('cambiar de pestaña conserva los demás parámetros y Resumen deja la URL limpia', async () => {
    await setup('?year=2026&branch=2&month=2026-10');
    await userEvent.click(tab('Matriz anual'));
    expect(url()).toBe('?year=2026&branch=2&month=2026-10&tab=matrix');
    await userEvent.click(tab('Resumen'));
    expect(url()).toBe('?year=2026&branch=2&month=2026-10');
  });

  it('Atrás desde un analito regresa a la misma pestaña', async () => {
    await setup('?year=2026&branch=2');
    await userEvent.click(tab('Matriz anual'));
    await userEvent.click(panel().getByText('VCM'));
    expect(url()).toContain('analyte=32');
    expect(screen.queryByRole('tablist', { name: 'Secciones del tablero' })).not.toBeInTheDocument();
    await goBack();
    await waitFor(() => expect(tab('Matriz anual')).toHaveAttribute('aria-selected', 'true'));
  });

  it('la gráfica del analito va en la URL y no altera la pestaña de la sede', async () => {
    await setup('?year=2026&branch=2&tab=matrix');
    await userEvent.click(panel().getByText('VCM'));
    expect(tab('Sigma')).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(tab('Sesgo'));
    expect(url()).toBe('?year=2026&branch=2&tab=matrix&analyte=32&view=bias');
    expect(panel().getByRole('group', { name: /^Sesgo por nivel/ })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Nivel del tablero' })).getByRole('button', { name: 'CIDE' }));
    expect(url()).toBe('?year=2026&branch=2&tab=matrix');
    expect(tab('Matriz anual')).toHaveAttribute('aria-selected', 'true');
  });

  it('con un área elegida no hay pestaña Áreas; al volver a la sede se recupera', async () => {
    await setup('?year=2026&branch=2&tab=areas');
    await userEvent.click(panel().getByText('Hematología'));
    expect(screen.queryByRole('tab', { name: 'Áreas' })).not.toBeInTheDocument();
    expect(tab('Resumen')).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: 'CIDE' }));
    expect(tab('Áreas')).toHaveAttribute('aria-selected', 'true');
  });

  it('una sede con una sola área no ofrece el comparativo', async () => {
    await setup('?year=2026&branch=2&tab=areas', ANALYTES.slice(0, 1));
    expect(screen.queryByRole('tab', { name: 'Áreas' })).not.toBeInTheDocument();
    expect(tab('Resumen')).toHaveAttribute('aria-selected', 'true');
  });

  it('se recorre con el teclado y cada pestaña nombra su panel', async () => {
    await setup('?year=2026&branch=2');
    tab('Resumen').focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(tab('Matriz anual')).toHaveFocus();
    expect(screen.getByRole('tabpanel', { name: 'Matriz anual' })).toHaveAttribute('id', tab('Matriz anual').getAttribute('aria-controls'));
    await userEvent.keyboard('{Home}{ArrowRight}');
    expect(tab('Áreas')).toHaveFocus();
    expect(tab('Resumen')).toHaveAttribute('tabindex', '-1');
  });
});
