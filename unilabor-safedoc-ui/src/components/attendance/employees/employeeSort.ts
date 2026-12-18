import type { EmployeeSort } from '../../../api/service.api-attendance-employees';

export const DEFAULT_EMPLOYEE_SORT: EmployeeSort = 'name_asc';

export const EMPLOYEE_SORT_OPTIONS: ReadonlyArray<{ value: EmployeeSort; label: string }> = [
  { value: 'name_asc', label: 'Nombre A–Z' },
  { value: 'name_desc', label: 'Nombre Z–A' },
  { value: 'number_asc', label: 'N.º empleado ascendente' },
  { value: 'number_desc', label: 'N.º empleado descendente' },
  { value: 'seniority_asc', label: 'Antigüedad ascendente' },
  { value: 'seniority_desc', label: 'Antigüedad descendente' },
];

/** Orden leído de la URL; un valor desconocido cae en el orden por defecto. */
export const parseEmployeeSort = (value: string | null): EmployeeSort =>
  EMPLOYEE_SORT_OPTIONS.find((option) => option.value === value)?.value ?? DEFAULT_EMPLOYEE_SORT;
