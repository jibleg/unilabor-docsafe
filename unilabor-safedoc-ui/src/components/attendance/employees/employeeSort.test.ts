import { describe, expect, it } from 'vitest';
import { EMPLOYEE_SORT_OPTIONS, parseEmployeeSort } from './employeeSort';

describe('parseEmployeeSort', () => {
  it('conserva las opciones válidas', () => {
    for (const { value } of EMPLOYEE_SORT_OPTIONS) expect(parseEmployeeSort(value)).toBe(value);
  });

  it('usa nombre A–Z si falta o es desconocido', () => {
    expect(parseEmployeeSort(null)).toBe('name_asc');
    expect(parseEmployeeSort('otro')).toBe('name_asc');
  });
});
