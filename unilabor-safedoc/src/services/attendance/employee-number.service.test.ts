import type { PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pool from '../../config/db';
import { branchNumberPrefix, formatNextNumber, getNextEmployeeNumber } from './employee-number.service';

describe('regla del numero de empleado', () => {
  it('el prefijo sale de la letra de la sucursal, tambien en sucursales futuras', () => {
    expect(['A', 'B', 'D', 'E', 'F', 'G', 'H', 'z '].map(branchNumberPrefix)).toEqual(['01', '02', '04', '05', '06', '07', '08', '26']);
    expect([null, '', 'AB', '8', 'Ñ'].map(branchNumberPrefix)).toEqual([null, null, null, null, null]);
  });

  it('continua desde el mas alto y se detiene en 9999', () => {
    expect(formatNextNumber('02', 74)).toBe('020075');
    expect(formatNextNumber('05', 0)).toBe('050001');
    expect(formatNextNumber('01', 9998)).toBe('019999');
    expect(formatNextNumber('01', 9999)).toBeNull();
  });
});

/** Contra la BD LOCAL con una sucursal propia, en una transaccion que se revierte. */
describe('getNextEmployeeNumber', () => {
  let ready = false;
  let client: PoolClient;
  let branchId: number;
  let seq = 0;

  beforeAll(async () => {
    ready = await pool
      .query("SELECT 1 FROM public.helpdesk_asset_units WHERE UPPER(code) = 'X'")
      .then((r) => r.rows.length === 0, () => false);
  });
  afterAll(async () => {
    await pool.end().catch(() => undefined);
  });
  beforeEach(async (ctx) => {
    if (!ready) return ctx.skip();
    client = await pool.connect();
    await client.query('BEGIN');
    const { rows } = await client.query(
      "INSERT INTO public.helpdesk_asset_units (code, name, sort_order) VALUES ('X', 'Sucursal de prueba', 999) RETURNING id",
    );
    branchId = Number(rows[0].id);
  });
  afterEach(async () => {
    if (!client) return;
    await client.query('ROLLBACK');
    client.release();
  });

  const addEmployee = async (number: string | null): Promise<number> => {
    seq += 1;
    const code = `TN-${Date.now()}-${seq}`;
    const { rows } = await client.query(
      'INSERT INTO public.employees (employee_code, full_name, email) VALUES ($1, $1, $2) RETURNING id',
      [code, `${code.toLowerCase()}@test.local`],
    );
    await client.query('INSERT INTO attendance.employee_profiles (employee_id, device_employee_number) VALUES ($1, $2)', [rows[0].id, number]);
    return Number(rows[0].id);
  };

  it('sucursal sin numeros empieza en 0001 e ignora los de otro formato', async () => {
    await addEmployee('24');
    await addEmployee('2400999');
    expect(await getNextEmployeeNumber(await addEmployee(null), branchId, client)).toBe('240001');
  });

  it('sigue al mas alto aunque haya huecos, sin contar el propio', async () => {
    await addEmployee('240003');
    await addEmployee('240010');
    const own = await addEmployee('240011');
    expect(await getNextEmployeeNumber(await addEmployee(null), branchId, client)).toBe('240012');
    expect(await getNextEmployeeNumber(own, branchId, client)).toBe('240011');
  });

  it('respeta los numeros que solo existen en checadas sin vincular', async () => {
    await client.query(
      `INSERT INTO attendance.punches (device_employee_number, source, branch_id, punched_at, review_status, terminal_id, device_event_serial)
       SELECT '240069', 'terminal', $1, NOW(), 'pending', t.id, 'prueba-numero' FROM attendance.terminals t LIMIT 1`,
      [branchId],
    );
    const { rows } = await client.query("SELECT 1 FROM attendance.punches WHERE device_employee_number = '240069'");
    expect(rows).toHaveLength(1);
    expect(await getNextEmployeeNumber(await addEmployee(null), branchId, client)).toBe('240070');
  });

  it('rechaza sucursal o colaborador inexistentes', async () => {
    await expect(getNextEmployeeNumber(await addEmployee(null), 999999999, client)).rejects.toThrow('ATTENDANCE_INVALID');
    await expect(getNextEmployeeNumber(999999999, branchId, client)).rejects.toThrow('ATTENDANCE_NOT_FOUND');
  });
});
