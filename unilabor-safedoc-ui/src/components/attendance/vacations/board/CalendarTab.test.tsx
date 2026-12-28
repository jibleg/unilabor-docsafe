import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CalendarTab } from './CalendarTab';

vi.mock('../../../../api/service.api-vacations', () => ({
  listPositionKeys: () => Promise.resolve([]),
  getCalendar: () =>
    Promise.resolve({
      days: [{ date: '2027-01-23', holiday: null, adjacent: null, marks: [] }],
      people: {
        '2027-01-23': ['Mariana Bustillos Gómez', 'Nury Luna Montejo'].map((full_name, index) => ({
          employee_id: index + 1, full_name, branch_name: null, position: null, status: 'approved', hire_date: null, request_id: null, folio: null,
        })),
      },
      over_quota: {},
    }),
}));
vi.mock('./DayRequestsPanel', () => ({ DayRequestsPanel: () => null }));

describe('CalendarTab · búsqueda por nombre', () => {
  it('deja solo a quien coincide, avisa si no hay nadie y se limpia', async () => {
    const noop = vi.fn();
    render(<CalendarTab semesterId={1} branchId="" reloadKey={0} today="2026-12-28" canManage={false} onOpenEmployee={noop} onOpenRequest={noop} onChanged={noop} />);
    await screen.findByText('Nury Luna');
    const input = screen.getByLabelText('Buscar colaborador por nombre');

    fireEvent.change(input, { target: { value: 'gomez' } });
    expect(screen.getByText('Mariana Bustillos')).toBeTruthy();
    expect(screen.queryByText('Nury Luna')).toBeNull();
    expect(screen.getByRole('radio', { name: /Enero/i }).textContent).toContain('1');

    fireEvent.change(input, { target: { value: 'pedro' } });
    expect(screen.getByText(/Nadie con ese nombre/)).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Limpiar búsqueda'));
    expect(screen.getByText('Nury Luna')).toBeTruthy();
  });
});
