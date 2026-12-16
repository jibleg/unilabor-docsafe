import type { PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pool from '../../config/db';
import { getAttendanceEmployee } from './employee-profiles.service';
import { assignEmployerTo, createEmployer, setEmployeeEmployer, updateEmployer } from './employers.service';
import { linkPunchesOfNumber } from './unlinked-punches.service';
import { UNKNOWN_EMPLOYEE_REASON } from './punch-mapping';

/** Contra la BD LOCAL, en una transaccion que se revierte. */
describe('patron y checadas anteriores', () => {
  let ready = false;
  let client: PoolClient;
  let userId: string;
  let employeeId: number;
  let first: number;
  let second: number;
  const NUMBER = '99887766554433';

  beforeAll(async () => {
    ready = await pool.query('SELECT 1 FROM attendance.employers LIMIT 1').then(() => true, () => false);
  });
  afterAll(async () => {
    await pool.end().catch(() => undefined);
  });
  const employer = (taxId: string) =>
    createEmployer({ person_type: 'company', legal_name: `Prueba ${taxId}`, tax_id: taxId, employer_registration: null, is_active: true }, userId, client);
  beforeEach(async (ctx) => {
    if (!ready) return ctx.skip();
    client = await pool.connect();
    await client.query('BEGIN');
    userId = (await client.query('SELECT id FROM public.users LIMIT 1')).rows[0].id;
    const code = `TP-${Date.now()}`;
    const { rows } = await client.query("INSERT INTO public.employees (employee_code, full_name, email) VALUES ($1, $1, $1 || '@test.local') RETURNING id::int AS id", [code]);
    employeeId = rows[0].id;
    await client.query('INSERT INTO attendance.employee_profiles (employee_id, device_employee_number) VALUES ($1, $2)', [employeeId, NUMBER]);
    first = (await employer('ZZZ010101AB1')).id;
    second = (await employer('ZZZ010101AB2')).id;
  });
  afterEach(async () => {
    if (!client) return;
    await client.query('ROLLBACK');
    client.release();
  });

  const assign = (employerId: number, date: string) => setEmployeeEmployer(client, employeeId, { employer_id: employerId, start_date: date }, userId);
  const history = async () =>
    (
      await client.query(
        'SELECT employer_id::int AS e, start_date::text AS s, end_date::text AS f FROM attendance.employee_employers WHERE employee_id = $1 ORDER BY start_date',
        [employeeId],
      )
    ).rows;

  it('cambiar de patron cierra el anterior el dia previo', async () => {
    expect(await assign(first, '2027-01-01')).toBe(true);
    expect(await assign(first, '2027-02-01')).toBe(false);
    expect(await assign(second, '2027-03-01')).toBe(true);
    expect(await history()).toEqual([
      { e: first, s: '2027-01-01', f: '2027-02-28' },
      { e: second, s: '2027-03-01', f: null },
    ]);
    expect((await getAttendanceEmployee(employeeId, client)).employer).toEqual({ id: second, legal_name: 'Prueba ZZZ010101AB2', start_date: '2027-03-01' });
  });

  it('la misma fecha o una anterior corrige el tramo, sin invadir el previo', async () => {
    await assign(first, '2027-01-01');
    await assign(second, '2027-01-01');
    expect(await history()).toEqual([{ e: second, s: '2027-01-01', f: null }]);
    await assign(first, '2027-03-01');
    await assign(first, '2027-02-15');
    expect(await history()).toEqual([
      { e: second, s: '2027-01-01', f: '2027-02-14' },
      { e: first, s: '2027-02-15', f: null },
    ]);
    await expect(assign(second, '2027-01-01')).rejects.toMatchObject({ code: 'ATTENDANCE_CONFLICT' });
  });

  it('no desactiva un patron con colaboradores ni asigna uno inactivo', async () => {
    await assign(first, '2027-01-01');
    const input = { person_type: 'company' as const, legal_name: 'Prueba', tax_id: 'ZZZ010101AB1', employer_registration: null, is_active: false };
    await expect(updateEmployer(first, input, client)).rejects.toMatchObject({ code: 'ATTENDANCE_CONFLICT' });
    await updateEmployer(second, { ...input, tax_id: 'ZZZ010101AB2' }, client);
    await expect(assignEmployerTo(client, employeeId, { employer_id: second, start_date: '2027-02-01' }, userId)).rejects.toMatchObject({ code: 'ATTENDANCE_INVALID' });
  });

  it('la ficha oculta la CURP', async () => {
    await client.query("UPDATE attendance.employee_profiles SET curp = 'HEGG560427MVZRRL04' WHERE employee_id = $1", [employeeId]);
    const employee = await getAttendanceEmployee(employeeId, client);
    expect(employee.curp_masked).toBe('HEGG••••••••••••04');
    expect(JSON.stringify(employee)).not.toContain('HEGG560427MVZRRL04');
  });

  it('vincula solo las checadas sin dueño de su numero, conserva la hora y resuelve su revision', async () => {
    const insert = (number: string, punchedAt: string, receivedAt: string, status: string, reason: string | null, owner: number | null = null) =>
      client.query(
        `INSERT INTO attendance.punches (employee_id, device_employee_number, source, punched_at, received_at, review_status, review_reason)
         VALUES ($1, $2, 'terminal', $3, $4, $5, $6)`,
        [owner, number, punchedAt, receivedAt, status, reason],
      );
    const other = (await client.query('SELECT id FROM public.employees WHERE id <> $1 LIMIT 1', [employeeId])).rows[0].id;
    await insert(NUMBER, '2026-10-01T14:00:00Z', '2026-10-01T14:00:05Z', 'pending', UNKNOWN_EMPLOYEE_REASON);
    await insert(NUMBER, '2026-10-02T14:00:00Z', '2026-10-02T14:40:00Z', 'pending', UNKNOWN_EMPLOYEE_REASON);
    await insert(NUMBER, '2026-10-03T14:00:00Z', '2026-10-03T14:00:05Z', 'rejected', 'Prueba');
    await insert(NUMBER, '2026-10-04T14:00:00Z', '2026-10-04T14:00:05Z', 'none', null, other);
    await insert('11223344556677', '2026-10-01T14:00:00Z', '2026-10-01T14:00:05Z', 'pending', UNKNOWN_EMPLOYEE_REASON);
    expect((await getAttendanceEmployee(employeeId, client)).unlinked_punches).toBe(3);

    const result = await linkPunchesOfNumber(client, employeeId, 5);
    expect(result).toMatchObject({ linked: 3, from: new Date('2026-10-01T14:00:00Z'), to: new Date('2026-10-03T14:00:00Z') });
    const { rows } = await client.query('SELECT punched_at, review_status, review_reason FROM attendance.punches WHERE employee_id = $1 ORDER BY punched_at', [employeeId]);
    expect(rows.map((row) => row.review_status)).toEqual(['none', 'pending', 'rejected']);
    expect(rows[1].review_reason).toMatch(/Desfase/);
    expect((await getAttendanceEmployee(employeeId, client)).unlinked_punches).toBe(0);
    expect((await linkPunchesOfNumber(client, employeeId, 5)).linked).toBe(0);
  });
});
