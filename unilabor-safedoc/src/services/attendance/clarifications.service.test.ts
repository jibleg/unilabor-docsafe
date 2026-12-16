import type { PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pool from '../../config/db';
import { acceptClarification, createClarification, getClarificationDetail, listOwnClarifications, rejectClarification } from './clarifications.service';
import { recalculateRange } from './day-recalculation.service';
import { addDays } from './engine/time';
import { todayInZone } from './timezone';

/** Contra la BD LOCAL, en transaccion con ROLLBACK. Sin correos: solo salen fuera de una transaccion ajena. */
let available = false;
let userId = '';
let client: PoolClient;
const DAY = addDays(todayInZone('America/Mexico_City'), -3);

beforeAll(async () => {
  try {
    const { rows } = await pool.query(`SELECT to_regclass('attendance.clarifications') IS NOT NULL AS ok, (SELECT id FROM public.users WHERE is_active LIMIT 1) AS user_id`);
    available = Boolean(rows[0]?.ok && rows[0]?.user_id);
    userId = rows[0]?.user_id;
  } catch {
    available = false;
  }
});
afterAll(async () => { await pool.end().catch(() => undefined); });
beforeEach(async (ctx) => {
  if (!available) return ctx.skip();
  client = await pool.connect();
  await client.query('BEGIN');
});
afterEach(async () => {
  if (!client) return;
  await client.query('ROLLBACK');
  client.release();
});

const one = async (sql: string, values: unknown[]): Promise<number> => Number((await client.query(sql, values)).rows[0].id);
const actor = () => ({ userId, ip: null });

/** Persona con turno de 09:00 a 18:00 que checo su entrada pero no su salida. */
const person = async (tag: string): Promise<number> => {
  const stamp = `${tag}${Date.now()}`;
  const employee = await one(`INSERT INTO public.employees (employee_code, full_name, email) VALUES ($1, 'Persona de prueba', $2) RETURNING id`, [stamp.slice(-20), `${stamp}@test.local`]);
  await client.query('INSERT INTO attendance.employee_profiles (employee_id, is_enabled) VALUES ($1, TRUE)', [employee]);
  const shift = await one(`INSERT INTO attendance.shifts (name, start_time, end_time, break_minutes) VALUES ($1, '09:00', '18:00', 60) RETURNING id`, [`T ${stamp}`]);
  await client.query(`INSERT INTO attendance.shift_assignments (employee_id, shift_id, start_date, repeats_weekly, weekdays) VALUES ($1, $2, '2026-01-01', TRUE, '{1,2,3,4,5,6,7}')`, [employee, shift]);
  await client.query(
    `INSERT INTO attendance.punches (employee_id, source, punched_at, verification_method) VALUES ($1, 'terminal', $2, 'face')`,
    [employee, `${DAY} 09:00-06:00`],
  );
  await recalculateRange({ from: DAY, to: DAY, employeeIds: [employee] }, { client });
  return employee;
};
const result = async (employee: number) =>
  (await client.query(`SELECT day_result, worked_hours::float8 AS hours FROM attendance.daily_results WHERE employee_id = $1 AND work_date = $2::date`, [employee, DAY])).rows[0];
const ask = (employee: number, over: object = {}) =>
  createClarification(employee, { work_date: DAY, kind: 'missing_out', requested_in: undefined, requested_out: '18:05', comment: 'Se fue la luz al salir', ...over }, undefined, actor(), client);

describe('aclaraciones de asistencia', () => {
  it('aceptar agrega la checada, corrige el dia, deja historial y conserva la original', async () => {
    const employee = await person('a');
    expect((await result(employee)).day_result).toBe('absent');
    const request = await ask(employee);
    await expect(ask(employee)).rejects.toMatchObject({ publicMessage: expect.stringContaining('en revisión') });

    const detail = await getClarificationDetail(request.id, client);
    expect(detail.suggested_punches).toEqual([{ punch_type: 'out', date: DAY, time: '18:05' }]);
    const { clarification } = await acceptClarification(request.id, { punches: detail.suggested_punches, response: 'De acuerdo' }, actor(), client);
    expect(clarification).toMatchObject({ status: 'accepted', punches_created: 1, response: 'De acuerdo' });
    expect(await result(employee)).toMatchObject({ day_result: 'present' });

    const after = await getClarificationDetail(request.id, client);
    expect(after.day.punches.map((punch) => punch.source)).toEqual(['terminal', 'manual']);
    expect(after.day.versions.map((version) => version.version)).toEqual([2, 1]);
    expect(after.day.versions[0]!.note).toContain('Se fue la luz');
    await expect(rejectClarification(request.id, 'Ya no aplica', actor(), client)).rejects.toMatchObject({ publicMessage: expect.stringContaining('ya fue respondida') });
  });

  it('rechazar no cambia el dia y cada quien ve solo lo suyo', async () => {
    const employee = await person('b');
    const other = await person('c');
    const request = await ask(employee);
    await rejectClarification(request.id, 'La cámara muestra la salida a las 17:00', actor(), client);
    expect((await result(employee)).day_result).toBe('absent');
    expect(await listOwnClarifications(employee, client)).toMatchObject([{ id: request.id, status: 'rejected' }]);
    expect(await listOwnClarifications(other, client)).toEqual([]);
  });

  it('rechaza dias fuera de plazo o sin cerrar, y la solicitud no se edita ni se borra', async () => {
    const employee = await person('d');
    await expect(ask(employee, { work_date: '2026-01-05' })).rejects.toMatchObject({ publicMessage: expect.stringContaining('venció') });
    await expect(ask(employee, { work_date: todayInZone('America/Mexico_City') })).rejects.toMatchObject({ publicMessage: expect.stringContaining('ya cerrados') });
    const request = await ask(employee);
    for (const sql of [`UPDATE attendance.clarifications SET comment = 'otra cosa' WHERE id = $1`, 'DELETE FROM attendance.clarifications WHERE id = $1']) {
      await client.query('SAVEPOINT s');
      await expect(client.query(sql, [request.id])).rejects.toThrow();
      await client.query('ROLLBACK TO SAVEPOINT s');
    }
  });
});
