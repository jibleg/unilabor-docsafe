import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import * as service from '../../api/service.api-quality-indicators';
import type { CaptureItem, PeriodItem } from '../../api/service.api-quality-indicators';
import IndicatorCapturePage from './IndicatorCapturePage';

vi.mock('../../api/service.api-quality-indicators', async (original) => ({
  ...(await original<object>()), listIndicatorCaptureBranches: vi.fn(), getIndicatorCapture: vi.fn(), saveIndicatorResult: vi.fn(),
}));
const api = vi.mocked(service);

const item = (id: number, name: string, results: Array<number | null>): CaptureItem =>
  ({
    branch_indicator_id: id, number: 1, name, frequency: 'QUARTERLY', kind: 'PERCENT', direction: 'HIGHER', unit: '%', yellow_from: 90, can_capture: true, default_denominator: null,
    formula: 'a / b', numerator_label: 'Casos', denominator_label: 'Total', responsibles: [], warnings: [],
    periods: results.map((value, i): PeriodItem => ({
      period: `2026-${['01', '04', '07', '10'][i]}`, state: 'OPEN', in_progress: false, due_date: null, target: 95, light: value === null ? null : 'GREEN', compliance: null, unlock: null,
      result: value === null ? null : { numerator: value, denominator: 100, value, notes: null, version: 1, updated_at: '2026-04-02T12:00:00Z', updated_by_name: null },
    })),
  }) as unknown as CaptureItem;

it('al guardar se queda en el periodo y al cambiar de unidad no se vacía la página', async () => {
  let arrive: (items: CaptureItem[]) => void = () => undefined;
  api.listIndicatorCaptureBranches.mockResolvedValue([{ id: 1, name: 'UNILABOR CENTRO' }, { id: 2, name: 'UNILABOR CIDE' }] as never);
  api.getIndicatorCapture.mockImplementation((id) => (id === 1 ? Promise.resolve([item(11, 'De Centro', [null, null, null, null])]) : new Promise((resolve) => { arrive = resolve; })));
  api.saveIndicatorResult.mockResolvedValue(item(11, 'De Centro', [99, null, null, null]));
  render(<IndicatorCapturePage />);

  expect(await screen.findByRole('heading', { name: 'De Centro' })).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Casos'), '99');
  await userEvent.type(screen.getByLabelText('Total'), '100');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(screen.getByRole('button', { name: /Historial/ })).toBeInTheDocument());
  expect(screen.getByLabelText('Periodo')).toHaveTextContent('T1 · ene–mar');
  expect(screen.queryByRole('table')).not.toBeInTheDocument();

  await userEvent.click(screen.getByLabelText('Periodo'));
  await userEvent.click(screen.getByRole('button', { name: /T3 · jul–sep\s*Pendiente/ }));
  expect(screen.getByLabelText('Periodo')).toHaveTextContent('T3 · jul–sep');
  expect(screen.getByLabelText('Casos')).toHaveValue('');

  await userEvent.click(within(screen.getByRole('group', { name: 'Unidad' })).getByRole('button', { name: 'CIDE' }));
  // Sigue a la vista lo de Centro, pero sin poder capturarse.
  expect(screen.getByRole('heading', { name: 'De Centro' }).closest('[inert]')).not.toBeNull();
  arrive([item(22, 'De CIDE', [98, null, null, null])]);
  expect((await screen.findByRole('heading', { name: 'De CIDE' })).closest('[inert]')).toBeNull();
  expect(screen.getByLabelText('Periodo')).toHaveTextContent('T2 · abr–jun');
});
