import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RequestsTab } from '../../../components/attendance/vacations/board/RequestsTab';
import { RequestsTable } from '../../../components/attendance/vacations/RequestsTable';
import type { VacationRequestDetail, VacationRequestItem } from '../../../types/vacations';
import { callsTo, installHarness, renderPage, respond } from './harness';

vi.mock('../../../api/axios', async () => (await import('./harness')).axiosModule());
vi.mock('../../../utils/notify', async () => (await import('./harness')).notifyModule());
installHarness();

const FOLIO = 'VAC-2027-0007';
const NAME = 'Colaboradora de Prueba';

const item: VacationRequestItem = {
  id: 7,
  folio: FOLIO,
  kind: 'request',
  kind_label: 'Solicitud',
  status: 'submitted',
  employee: { id: 3, full_name: NAME, employee_code: 'E-3', position: 'Química', branch_name: 'Centro', hire_date: '2020-01-06' },
  semester_id: 1,
  submitted_at: '2026-12-10T16:00:00.000Z',
  resolved_at: null,
  first_day: '2027-02-01',
  last_day: '2027-02-02',
  requested_days: 2,
  approved_days: null,
  is_extemporaneous: false,
  window_tier: 1,
  is_privileged: false,
  captured_on_behalf: false,
  warnings: 0,
  waiting_days: 0,
};

const detail: VacationRequestDetail = {
  ...item,
  reason: null,
  resolution_notes: null,
  resolved_by_name: null,
  submitted_by_name: null,
  advance_authorized: false,
  has_signature: true,
  substitute: null,
  parent: null,
  days: [{ date: '2027-02-01', operation: 'add', working: true, decision: 'pending' }],
  submitted_warnings: [],
  current_warnings: [],
  allotment: null,
  competitors: [],
  same_role: {},
};

describe('Solicitudes de vacaciones', () => {
  it.each([
    ['folio', `Abrir solicitud ${FOLIO}`],
    ['nombre', `Abrir solicitud de ${NAME}`],
  ])('clic en %s abre el drawer con la solicitud y sus acciones', async (_caso, label) => {
    respond('GET', '/attendance/vacation-mgmt/requests', { data: [item], pagination: { page: 1, limit: 30, total: 1, pages: 1 } });
    respond('GET', '/attendance/vacation-mgmt/requests/7', detail);
    await renderPage(<RequestsTab semesterId={1} branchId="" canManage reloadKey={0} today="2026-12-18" onChanged={vi.fn()} />, '/attendance/vacations');

    const button = await screen.findByRole('button', { name: label });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(button);

    const drawer = await screen.findByRole('dialog', { name: FOLIO });
    expect(within(drawer).getByText(`Solicitud · ${NAME}`)).toBeInTheDocument();
    for (const action of ['Aprobar todo', 'Guardar decisión', 'No aprobar', 'REH-REG-016']) {
      expect(within(drawer).getByRole('button', { name: action })).toBeInTheDocument();
    }
    expect(callsTo('GET', '/attendance/vacation-mgmt/requests/7')).toHaveLength(1);

    fireEvent.click(within(drawer).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('muestra la antigüedad en años y ordena por antigüedad descendente por omisión', async () => {
    respond('GET', '/attendance/vacation-mgmt/requests', { data: [item], pagination: { page: 1, limit: 30, total: 1, pages: 1 } });
    await renderPage(<RequestsTab semesterId={1} branchId="" canManage reloadKey={0} today="2026-12-18" onChanged={vi.fn()} />, '/attendance/vacations');

    expect(await screen.findByRole('cell', { name: '6 años' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Antigüedad' })).toBeInTheDocument();
    const sort = screen.getByRole('combobox', { name: 'Ordenar por' });
    expect(sort).toHaveValue('seniority_desc');
    expect(within(sort).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Antigüedad descendente', 'Antigüedad ascendente', 'Nombre ascendente', 'Nombre descendente',
    ]);
    expect(callsTo('GET', '/attendance/vacation-mgmt/requests').at(-1)?.params).toMatchObject({ sort: 'seniority_desc' });

    fireEvent.change(sort, { target: { value: 'name_asc' } });
    await waitFor(() => expect(callsTo('GET', '/attendance/vacation-mgmt/requests').at(-1)?.params).toMatchObject({ sort: 'name_asc', page: 1 }));
  });

  it('sin handler el folio y el nombre son solo texto', () => {
    render(<RequestsTable items={[item]} showEmployee />);
    expect(screen.getByText(FOLIO)).toBeInTheDocument();
    expect(screen.getByText(NAME)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('la fecha de ingreso solo aparece junto al colaborador', () => {
    const { rerender } = render(<RequestsTable items={[item]} showEmployee />);
    expect(screen.getByRole('columnheader', { name: 'Ingreso' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '06/01/2020' })).toBeInTheDocument();
    rerender(<RequestsTable items={[item]} />);
    expect(screen.queryByText('Ingreso')).not.toBeInTheDocument();
    expect(screen.queryByText('06/01/2020')).not.toBeInTheDocument();
  });

  it('sin folio se muestra el guion y el nombre sigue abriendo', () => {
    const onOpen = vi.fn();
    const noFolio = { ...item, folio: null };
    render(<RequestsTable items={[noFolio]} showEmployee onOpen={onOpen} />);
    expect(screen.getByText('—').tagName).toBe('TD');
    fireEvent.click(screen.getByRole('button', { name: `Abrir solicitud de ${NAME}` }));
    expect(onOpen).toHaveBeenCalledWith(noFolio);
  });
});
