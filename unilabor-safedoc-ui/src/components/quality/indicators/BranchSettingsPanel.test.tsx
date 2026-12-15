import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import * as service from '../../../api/service.api-quality-indicators';
import type { BranchSetting, IndicatorConfiguration } from '../../../api/service.api-quality-indicators';
import { BranchSettingsPanel } from './BranchSettingsPanel';

vi.mock('../../../api/service.api-quality-indicators', async (original) => ({ ...(await original<object>()), listBranchSettings: vi.fn() }));

const configuration = {
  indicators: [{ id: 1, number: 1, name: 'Satisfacción' }],
  branches: [{ id: 1, name: 'UNILABOR CENTRO' }, { id: 2, name: 'UNILABOR CIDE' }],
  candidates: [],
} as unknown as IndicatorConfiguration;
const setting = (days: number): BranchSetting[] => [{ indicator_id: 1, branch_indicator_id: 1, is_active: true, due_days: days, start_month: '2026-01', responsibles: [] }];

it('al cambiar de unidad conserva la tabla hasta que llega la nueva y recuerda las ya vistas', async () => {
  let arrive: (items: BranchSetting[]) => void = () => undefined;
  vi.mocked(service.listBranchSettings).mockImplementation((id) => (id === 1 ? Promise.resolve(setting(10)) : new Promise((resolve) => { arrive = resolve; })));
  render(<BranchSettingsPanel configuration={configuration} />);
  expect(await screen.findByText('10 días')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'CIDE' }));
  expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  // Lo que se ve aún es de la otra unidad: no se puede editar.
  expect(screen.getByText('10 días').closest('[inert]')).not.toBeNull();

  arrive(setting(20));
  await waitFor(() => expect(screen.getByText('20 días').closest('[inert]')).toBeNull());
  await userEvent.click(screen.getByRole('button', { name: 'CENTRO' }));
  expect(screen.getByText('10 días').closest('[inert]')).toBeNull();
});
