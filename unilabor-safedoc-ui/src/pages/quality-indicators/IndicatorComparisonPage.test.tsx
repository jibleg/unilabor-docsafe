import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import * as service from '../../api/service.api-quality-indicators';
import type { BoardItem } from '../../api/service.api-quality-indicators';
import IndicatorComparisonPage from './IndicatorComparisonPage';

vi.mock('../../api/service.api-quality-indicators', async (original) => ({ ...(await original<object>()), getIndicatorComparison: vi.fn() }));

const item = (id: number, branch: number, values: Array<number | null>): BoardItem =>
  ({
    id, branch_id: branch, branch_indicator_id: id * 10 + branch, number: id, name: `Indicador ${id}`, process: 'Global', frequency: 'QUARTERLY', kind: 'PERCENT', direction: 'HIGHER', unit: '%',
    periods: values.map((value, i) => ({
      period: ['2026-01', '2026-04', '2026-07', '2026-10'][i], state: i === 3 ? 'FUTURE' : 'OPEN', in_progress: false, target: 95,
      light: value === null ? null : value >= 95 ? 'GREEN' : 'RED', result: value === null ? null : { numerator: value, denominator: 100, value },
    })),
    accumulated: values[0] === null ? null : { numerator: 1, denominator: 1, value: values[0], target: 95, light: values[0]! >= 95 ? 'GREEN' : 'RED', compliance: null },
  }) as unknown as BoardItem;

it('compara cada indicador por unidad, sin total, y abre el detalle por periodo', async () => {
  vi.mocked(service.getIndicatorComparison).mockResolvedValue({
    branches: [{ id: 1, name: 'UNILABOR CENTRO' }, { id: 2, name: 'UNILABOR CIDE' }],
    items: [item(1, 1, [99, 98, 97, null]), item(1, 2, [80, null, null, null]), item(2, 1, [null, null, null, null])],
  });
  render(<IndicatorComparisonPage />);
  const table = await screen.findByRole('table');
  expect(within(table).getAllByRole('columnheader').map((head) => head.textContent)).toEqual(['Indicador', 'Meta', 'CENTRO', 'CIDE']);
  const [, first, second] = within(table).getAllByRole('row');
  // Los periodos por venir no cuentan como faltantes.
  expect(first).toHaveTextContent(/99\.0 %.*3 de 3.*80\.0 %.*Meta no cumplida.*1 de 3/);
  expect(second).toHaveTextContent(/Sin datos.*No se mide/);

  await userEvent.click(within(table).getByText('Indicador 1'));
  const dialog = await screen.findByRole('dialog', { name: '1. Indicador 1' });
  expect(within(dialog).getByText('T2 · abr–jun: 98.0 %, meta ≥ 95 %. Meta cumplida')).toBeInTheDocument();
  expect(within(dialog).getByText('T2 · abr–jun: sin captura')).toBeInTheDocument();
});
