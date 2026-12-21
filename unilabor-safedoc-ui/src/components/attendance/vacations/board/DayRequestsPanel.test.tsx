import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarPerson } from '../../../../types/vacations';
import { bySeniority, seniorityText, seniorityYears } from '../vacationFormat';
import { DayRequestsPanel } from './DayRequestsPanel';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), resolveRequest: vi.fn() }));
vi.mock('../../../../api/service.api-vacations', () => api);

const person = (over: Partial<CalendarPerson>): CalendarPerson => ({
  employee_id: 1, full_name: 'Ana', branch_name: 'CENTRO', position: 'Analista', status: 'pending', hire_date: '2020-03-10', request_id: 10, folio: 'VAC-10', ...over,
});

const people: CalendarPerson[] = [
  person({ employee_id: 1, full_name: 'Ana Nueva', hire_date: '2024-06-01', request_id: 10 }),
  person({ employee_id: 2, full_name: 'Beto Antiguo', hire_date: '2010-01-15', request_id: 11 }),
  person({ employee_id: 3, full_name: 'Caro Sin Fecha', hire_date: null, request_id: 12 }),
  person({ employee_id: 4, full_name: 'Dora Autorizada', status: 'approved', hire_date: '2015-12-20', request_id: 13 }),
];

const renderPanel = (canManage = true) => {
  const onChanged = vi.fn();
  render(
    <DayRequestsPanel date="2027-01-12" day={null} people={people} overQuota={[]} today="2026-12-18" canManage={canManage} onOpenEmployee={vi.fn()} onOpenRequest={vi.fn()} onChanged={onChanged} />,
  );
  return { onChanged };
};

describe('antigüedad', () => {
  it('cuenta años cumplidos a la fecha', () => {
    expect(seniorityYears('2015-12-20', '2026-12-18')).toBe(10);
    expect(seniorityYears('2015-12-18', '2026-12-18')).toBe(11);
    expect(seniorityText('2026-08-01', '2026-12-18')).toBe('menos de 1 año');
    expect(seniorityText(null, '2026-12-18')).toBe('Sin fecha de ingreso');
  });
  it('ordena la mayor antigüedad primero y sin fecha al final', () => {
    expect([...people].sort(bySeniority).map((item) => item.full_name)).toEqual(['Beto Antiguo', 'Dora Autorizada', 'Ana Nueva', 'Caro Sin Fecha']);
  });
});

describe('DayRequestsPanel', () => {
  beforeEach(() => {
    api.getRequest.mockReset().mockResolvedValue({
      id: 11, folio: 'VAC-11', status: 'submitted', allotment: null, same_role: { '2027-01-13': ['Eva Colega'] },
      competitors: [{ request_id: 20, folio: 'VAC-20', employee_name: 'Eva Colega', hire_date: '2012-05-02', status: 'submitted', overlap_days: ['2027-01-13'], is_current: false }],
      days: [{ date: '2027-01-12', operation: 'add', working: true, decision: 'pending' }, { date: '2027-01-13', operation: 'add', working: true, decision: 'pending' }],
    });
    api.resolveRequest.mockReset().mockResolvedValue({ status: 'approved', approved_days: 2, pending_days: 0, warnings: [] });
  });

  it('separa pendientes y autorizadas, por antigüedad, con ingreso y años', () => {
    renderPanel();
    const pending = screen.getByRole('region', { name: 'Pendientes de autorizar' });
    expect(within(pending).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('Beto Antiguo'), expect.stringContaining('Ana Nueva'), expect.stringContaining('Caro Sin Fecha'),
    ]);
    expect(within(pending).getByText(/Ingreso 15\/01\/2010/)).toHaveTextContent('16 años de antigüedad');
    const approved = screen.getByRole('region', { name: 'Autorizadas' });
    expect(within(approved).getByText('Dora Autorizada')).toBeInTheDocument();
    expect(within(approved).queryByRole('button', { name: 'Resolver' })).toBeNull();
  });

  const openModal = async () => {
    await userEvent.click(screen.getAllByRole('button', { name: 'Resolver' })[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Resolver días' });
    await within(dialog).findAllByRole('radiogroup');
    return dialog;
  };
  const pick = (dialog: HTMLElement, day: RegExp, option: string) =>
    userEvent.click(within(within(dialog).getByRole('radiogroup', { name: day })).getByRole('radio', { name: option }));

  it('resolver abre el modal con todos los días en pendiente y sin poder guardar', async () => {
    renderPanel();
    const dialog = await openModal();
    expect(api.getRequest).toHaveBeenCalledWith(11);
    expect(within(dialog).getAllByRole('radio', { name: 'Pendiente', checked: true })).toHaveLength(2);
    expect(within(dialog).getByRole('button', { name: /^Guardar/ })).toBeDisabled();
    expect(api.resolveRequest).not.toHaveBeenCalled();
  });

  it('«Todos: Autorizar» autoriza la solicitud completa', async () => {
    const { onChanged } = renderPanel();
    const dialog = await openModal();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Autorizar' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar (2 de 2)' }));
    expect(api.resolveRequest).toHaveBeenCalledWith(11, {
      decisions: [{ date: '2027-01-12', operation: 'add', approve: true }, { date: '2027-01-13', operation: 'add', approve: true }],
      notes: undefined,
      advance: false,
    });
    expect(onChanged).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('un día que se deja pendiente no se envía y no pide motivo', async () => {
    api.resolveRequest.mockResolvedValue({ status: 'submitted', approved_days: 1, pending_days: 1, warnings: [] });
    renderPanel();
    const dialog = await openModal();
    await pick(dialog, /12\/01\/2027/, 'Autorizar');
    expect(within(dialog).getByText(/1 por autorizar · 0 por rechazar · 1 siguen pendientes/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar (1 de 2)' }));
    expect(api.resolveRequest).toHaveBeenCalledWith(11, { decisions: [{ date: '2027-01-12', operation: 'add', approve: true }], notes: undefined, advance: false });
  });

  it('autoriza un día y rechaza otro en un solo paso, con motivo', async () => {
    api.resolveRequest.mockResolvedValue({ status: 'partially_approved', approved_days: 1, pending_days: 0, warnings: [] });
    renderPanel();
    const dialog = await openModal();
    await pick(dialog, /12\/01\/2027/, 'Autorizar');
    await pick(dialog, /13\/01\/2027/, 'Rechazar');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar (2 de 2)' }));
    expect(api.resolveRequest).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/Escribe el motivo/)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText('Motivo del rechazo'), 'Ese día el puesto queda sin cubrir');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar (2 de 2)' }));
    expect(api.resolveRequest).toHaveBeenCalledWith(11, {
      decisions: [{ date: '2027-01-12', operation: 'add', approve: true }, { date: '2027-01-13', operation: 'add', approve: false }],
      notes: 'Ese día el puesto queda sin cubrir',
      advance: false,
    });
  });

  it('en una solicitud con días ya resueltos solo ofrece los pendientes', async () => {
    api.getRequest.mockResolvedValue({
      id: 11, folio: 'VAC-11', status: 'submitted', allotment: null, same_role: {}, competitors: [],
      days: [
        { date: '2027-01-12', operation: 'add', working: true, decision: 'approved' },
        { date: '2027-01-13', operation: 'add', working: true, decision: 'rejected' },
        { date: '2027-01-14', operation: 'add', working: true, decision: 'pending' },
      ],
    });
    renderPanel();
    const dialog = await openModal();
    expect(within(dialog).getAllByRole('radiogroup')).toHaveLength(1);
    expect(within(dialog).getByText('Autorizado')).toBeInTheDocument();
    expect(within(dialog).getByText('Rechazado')).toBeInTheDocument();
    await pick(dialog, /14\/01\/2027/, 'Autorizar');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar (1 de 1)' }));
    expect(api.resolveRequest).toHaveBeenCalledWith(11, { decisions: [{ date: '2027-01-14', operation: 'add', approve: true }], notes: undefined, advance: false });
  });

  it('muestra en un tooltip quién más del puesto pidió el día', async () => {
    renderPanel();
    const dialog = await openModal();
    await userEvent.hover(within(dialog).getByText('Otro colaborador ya solicitó ese día'));
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('Eva Colega');
    expect(tip).toHaveTextContent('Pendiente de autorizar · VAC-20');
    expect(tip).toHaveTextContent('Ingreso 02/05/2012 · 14 años de antigüedad');
  });

  it('sin permiso de gestión no ofrece resolver', () => {
    renderPanel(false);
    expect(screen.queryByRole('button', { name: 'Resolver' })).toBeNull();
  });
});
