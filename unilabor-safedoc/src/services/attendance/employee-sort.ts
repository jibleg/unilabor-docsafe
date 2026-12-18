import type { EmployeeSort } from '../../schemas/attendance/employees.schema';

/**
 * Orden de la lista de colaboradores (alias `e` = public.employees, `p` = attendance.employee_profiles).
 * Solo fragmentos fijos: la opcion llega validada por Zod y nunca se interpola entrada del usuario.
 */

/**
 * Nombre en orden alfabetico espanol, sin distinguir acentos ni mayusculas y con la ñ despues de la n
 * («n~» queda tras cualquier «n» + letra). COLLATE "C" evita depender de la configuracion regional del servidor.
 */
const NAME_KEY = `public.f_unaccent(replace(lower(btrim(e.full_name)), 'ñ', 'n~')) COLLATE "C"`;

/** El numero se guarda como texto; numeric admite los 20 digitos. Los antiguos con letras dan NULL. */
const NUMBER_KEY = `CASE WHEN p.device_employee_number ~ '^[0-9]+$' THEN p.device_employee_number::numeric END`;

/** Al final, en ambos sentidos: primero los numeros con letras y luego quien no tiene numero. */
const byNumber = (direction: 'ASC' | 'DESC'): string =>
  `${NUMBER_KEY} ${direction} NULLS LAST, (COALESCE(p.device_employee_number, '') = ''), ${NAME_KEY}, e.id`;

export const EMPLOYEE_ORDER_BY: Record<EmployeeSort, string> = {
  name_asc: `${NAME_KEY}, e.id`,
  name_desc: `${NAME_KEY} DESC, e.id`,
  number_asc: byNumber('ASC'),
  number_desc: byNumber('DESC'),
  // Menor antiguedad = ingreso mas reciente. Sin fecha de ingreso, al final en ambos sentidos.
  seniority_asc: `e.hire_date DESC NULLS LAST, ${NAME_KEY}, e.id`,
  seniority_desc: `e.hire_date ASC NULLS LAST, ${NAME_KEY}, e.id`,
};
