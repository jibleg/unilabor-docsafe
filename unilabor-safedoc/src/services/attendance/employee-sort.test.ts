import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pool from '../../config/db';
import { EMPLOYEE_SORTS, employeesQuerySchema, type EmployeeSort } from '../../schemas/attendance/employees.schema';
import { EMPLOYEE_ORDER_BY } from './employee-sort';

describe('parametro sort', () => {
  it('acepta solo la lista cerrada y por defecto ordena por nombre A-Z', () => {
    expect(employeesQuerySchema.parse({}).sort).toBe('name_asc');
    for (const sort of EMPLOYEE_SORTS) expect(employeesQuerySchema.parse({ sort }).sort).toBe(sort);
    expect(employeesQuerySchema.safeParse({ sort: 'e.id; DROP TABLE x' }).success).toBe(false);
  });
});

/** Solo lectura: ordena filas literales en la BD local. Se omite si no hay conexion. */
describe('orden en PostgreSQL', () => {
  let available = false;

  beforeAll(async () => {
    available = await pool.query(`SELECT public.f_unaccent('a')`).then(() => true, () => false);
  });
  afterAll(async () => {
    await pool.end().catch(() => undefined);
  });

  beforeEach((ctx) => {
    if (!available) ctx.skip();
  });

  const ROWS = `(VALUES
    (1, 'Óscar Ruiz', '10'), (2, 'ana López', '2'), (3, 'Ñico Paz', NULL), (4, 'Nuria Gil', '100'),
    (5, 'ANA LOPEZ', '00000000000000000003'), (6, 'Álvaro Mora', 'TEST-3'), (7, 'Omar Díaz', NULL))`;

  const sortedIds = async (sort: EmployeeSort): Promise<number[]> => {
    const { rows } = await pool.query<{ id: number }>(
      `WITH src(id, full_name, device_employee_number) AS ${ROWS}
       SELECT e.id FROM src e JOIN src p ON p.id = e.id ORDER BY ${EMPLOYEE_ORDER_BY[sort]}`,
    );
    return rows.map((row) => row.id);
  };

  it.each<[EmployeeSort, number[]]>([
    ['name_asc', [6, 2, 5, 4, 3, 7, 1]],
    ['name_desc', [1, 7, 3, 4, 2, 5, 6]],
    ['number_asc', [2, 5, 1, 4, 6, 3, 7]],
    ['number_desc', [4, 1, 5, 2, 6, 3, 7]],
  ])('%s', async (sort, expected) => {
    expect(await sortedIds(sort)).toEqual(expected);
  });

  it.each<[EmployeeSort, number[]]>([
    ['seniority_desc', [2, 3, 1, 4]],
    ['seniority_asc', [1, 3, 2, 4]],
  ])('%s: sin fecha de ingreso al final', async (sort, expected) => {
    const { rows } = await pool.query<{ id: number }>(
      `WITH e(id, full_name, hire_date) AS (VALUES
         (1, 'Ana', DATE '2024-05-01'), (2, 'Beto', DATE '2010-01-15'), (3, 'Caro', DATE '2018-09-30'), (4, 'Dora', NULL::date))
       SELECT e.id FROM e ORDER BY ${EMPLOYEE_ORDER_BY[sort]}`,
    );
    expect(rows.map((row) => row.id)).toEqual(expected);
  });
});
