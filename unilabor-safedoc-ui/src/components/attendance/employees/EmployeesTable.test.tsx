import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { AttendanceEmployee } from '../../../api/service.api-attendance-employees';
import fixture from '../../../test/fixtures/attendance/employees.json';
import { EMPLOYEE_SORT_OPTIONS } from './employeeSort';
import { EmployeesTable } from './EmployeesTable';

vi.mock('./FaceThumb', () => ({ FaceThumb: () => null }));

const base = (fixture as unknown as { data: AttendanceEmployee[] }).data;

describe('EmployeesTable · antigüedad', () => {
  it('muestra los años cumplidos junto a la fecha de ingreso', () => {
    const employees = [
      { ...base[0]!, id: 901, hire_date: '2015-12-20' },
      { ...base[0]!, id: 902, hire_date: '2026-08-01' },
      { ...base[0]!, id: 903, hire_date: null },
    ];
    render(
      <MemoryRouter>
        <EmployeesTable employees={employees} canWrite={false} onToggle={vi.fn()} onEdit={vi.fn()} today="2026-12-18" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('columnheader', { name: 'Antigüedad' })).toBeInTheDocument();
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('10 años')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('menos de 1 año')).toBeInTheDocument();
    expect(within(rows[2]!).queryByText(/año/)).toBeNull();
  });

  it('el orden ofrece antigüedad ascendente y descendente', () => {
    expect(EMPLOYEE_SORT_OPTIONS.map((option) => option.label)).toEqual(expect.arrayContaining(['Antigüedad ascendente', 'Antigüedad descendente']));
  });
});
