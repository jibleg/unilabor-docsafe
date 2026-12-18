import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarPerson } from '../../../../types/vacations';
import { bySeniority, seniorityText, seniorityYears } from '../vacationFormat';
import { DayRequestsPanel } from './DayRequestsPanel';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), resolveRequest: vi.fn() }));
vi.mock('../../../../api/service.api-vacations', () => api);
vi.mock('../../../../utils/confirm', () => ({ confirmAction: vi.fn().mockResolvedValue(true) }));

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
    api.getRequest.mockReset().mockResolvedValue({ id: 11, folio: 'VAC-11', days: [{ date: '2027-01-12', operation: 'add' }, { date: '2027-01-13', operation: 'add' }] });
    api.resolveRequest.mockReset().mockResolvedValue({ status: 'approved', approved_days: 2, warnings: [] });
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
    expect(within(approved).queryByRole('button', { name: /Autorizar/ })).toBeNull();
  });

  it('autoriza la solicitud completa', async () => {
    const { onChanged } = renderPanel();
    await userEvent.click(screen.getAllByRole('button', { name: /^Autorizar$/ })[0]!);
    expect(api.getRequest).toHaveBeenCalledWith(11);
    expect(api.resolveRequest).toHaveBeenCalledWith(11, {
      decisions: [{ date: '2027-01-12', operation: 'add', approve: true }, { date: '2027-01-13', operation: 'add', approve: true }],
      notes: undefined,
      advance: false,
    });
    expect(onChanged).toHaveBeenCalled();
  });

  it('rechaza con motivo', async () => {
    api.resolveRequest.mockResolvedValue({ status: 'rejected', approved_days: 0, warnings: [] });
    renderPanel();
    await userEvent.click(screen.getAllByRole('button', { name: /Rechazar/ })[0]!);
    await userEvent.type(screen.getByLabelText('Motivo'), 'Rebasa el cupo del puesto');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rechazar' }));
    expect(api.resolveRequest).toHaveBeenCalledWith(11, expect.objectContaining({ notes: 'Rebasa el cupo del puesto', decisions: expect.arrayContaining([expect.objectContaining({ approve: false })]) }));
  });

  it('sin permiso de gestión no ofrece autorizar ni rechazar', () => {
    renderPanel(false);
    expect(screen.queryByRole('button', { name: /^Autorizar$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Rechazar/ })).toBeNull();
  });
});
