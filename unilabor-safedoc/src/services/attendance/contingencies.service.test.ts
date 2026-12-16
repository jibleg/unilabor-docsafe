import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pool from '../../config/db';
import { contingencySchema, type ContingencyInput } from '../../schemas/attendance/contingencies.schema';
import { captureContingency, expandContingencyRows, type ContingencyFile } from './contingencies.service';
import { renderContingencySheet } from './contingency-sheet-pdf';
import { addDays } from './engine/time';
import { todayInZone } from './timezone';

const DAY = addDays(todayInZone('America/Mexico_City'), -4);

describe('horas de la hoja', () => {
  const expand = (row: object) => expandContingencyRows({ work_date: '2026-12-01', rows: [{ employee_id: 1, ...row }] }).map((punch) => `${punch.type} ${punch.date} ${punch.time}`);
  it('ordena la jornada y pasa al dia siguiente en turno nocturno', () => {
    expect(expand({ in: '09:00', break_start: '14:00', break_end: '15:00', out: '18:00' })).toEqual([
      'in 2026-12-01 09:00', 'break_start 2026-12-01 14:00', 'break_end 2026-12-01 15:00', 'out 2026-12-01 18:00',
    ]);
    expect(expand({ in: '22:00', out: '06:00' })).toEqual(['in 2026-12-01 22:00', 'out 2026-12-02 06:00']);
    expect(() => expand({ in: '09:00', break_start: '08:00', out: '07:00' })).toThrow(/orden/);
  });
  it('valida el formulario', () => {
    const base = { branch_id: '1', work_date: '2026-12-01', reason: 'Corte de luz' };
    const ok = (rows: unknown) => contingencySchema.safeParse({ ...base, rows: JSON.stringify(rows) }).success;
    expect(ok([{ employee_id: 1, in: '09:00' }])).toBe(true);
    expect(ok([{ employee_id: 1 }])).toBe(false);
    expect(ok([{ employee_id: 1, in: '09:00' }, { employee_id: 1, out: '18:00' }])).toBe(false);
    expect(contingencySchema.safeParse({ ...base, rows: 'no es json' }).success).toBe(false);
  });
  it('genera la hoja', async () => {
    const people = Array.from({ length: 30 }, (_, i) => ({ id: i, full_name: `Persona ${i}`, number: `0100${i}` }));
    expect((await renderContingencySheet({ branch: 'Centro', people }, null)).subarray(0, 4).toString()).toBe('%PDF');
  });
});

describe('captura de contingencia', () => {
  let ready = false;
  let client: PoolClient;
  let userId = '';
  let branchId = 0;
  let dir = '';
  let file: ContingencyFile;

  beforeAll(async () => {
    ready = await pool.query('SELECT 1 FROM attendance.contingencies LIMIT 1').then(() => true, () => false);
  });
  afterAll(async () => {
    await pool.end().catch(() => undefined);
  });
  beforeEach(async (ctx) => {
    if (!ready) return ctx.skip();
    dir = await mkdtemp(path.join(os.tmpdir(), 'hoja-'));
    file = { path: path.join(dir, 'hoja.pdf'), originalname: 'hoja.pdf', mimetype: 'application/pdf', size: 4 };
    await writeFile(file.path, 'hoja');
    client = await pool.connect();
    await client.query('BEGIN');
    userId = (await client.query('SELECT id FROM public.users LIMIT 1')).rows[0].id;
    branchId = Number((await client.query('SELECT id FROM public.helpdesk_asset_units WHERE is_active ORDER BY id LIMIT 1')).rows[0].id);
  });
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    if (!client) return;
    await client.query('ROLLBACK');
    client.release();
  });

  const person = async (tag: string): Promise<number> => {
    const stamp = `${tag}${Date.now()}`;
    const one = async (sql: string, values: unknown[]) => Number((await client.query(sql, values)).rows[0].id);
    const id = await one(`INSERT INTO public.employees (employee_code, full_name, email, branch_id) VALUES ($1, $2, $3, $4) RETURNING id`, [stamp, `Prueba ${tag}`, `${stamp}@test.local`, branchId]);
    await client.query('INSERT INTO attendance.employee_profiles (employee_id, is_enabled) VALUES ($1, TRUE)', [id]);
    const shift = await one(`INSERT INTO attendance.shifts (name, start_time, end_time, break_minutes) VALUES ($1, '09:00', '18:00', 60) RETURNING id`, [`T ${stamp}`]);
    await client.query(`INSERT INTO attendance.shift_assignments (employee_id, shift_id, start_date, repeats_weekly, weekdays) VALUES ($1, $2, '2026-01-01', TRUE, '{1,2,3,4,5,6,7}')`, [id, shift]);
    return id;
  };
  const input = (rows: ContingencyInput['rows'], over: Partial<ContingencyInput> = {}): ContingencyInput => ({ branch_id: branchId, work_date: DAY, reason: 'Corte de luz', rows, ...over });

  it('registra a varias personas con la hora original y recalcula el dia', async () => {
    const [a, b] = [await person('a'), await person('b')];
    const body = input([{ employee_id: a, in: '09:00', out: '18:00' }, { employee_id: b, in: '09:05', out: '18:10' }]);
    expect(await captureContingency(body, file, userId, client)).toMatchObject({ people: 2, punches: 4, recalculated: true });
    const { rows } = await client.query('SELECT employee_id::int AS id, day_result FROM attendance.daily_results WHERE work_date = $1 AND employee_id = ANY($2::bigint[]) ORDER BY 1', [DAY, [a, b]]);
    expect(rows).toEqual([{ id: a, day_result: 'present' }, { id: b, day_result: 'present' }]);
    const punch = (await client.query(
      `SELECT source, to_char(punched_at AT TIME ZONE 'UTC' - INTERVAL '6 hours', 'YYYY-MM-DD HH24:MI') AS original, received_at > punched_at AS later, manual_justification
         FROM attendance.punches WHERE employee_id = $1 ORDER BY punched_at`, [a])).rows[0];
    expect(punch).toEqual({ source: 'contingency', original: `${DAY} 09:00`, later: true, manual_justification: 'Corte de luz' });
    await expect(captureContingency(body, file, userId, client)).rejects.toMatchObject({ code: 'ATTENDANCE_CONFLICT' });
  });

  it('rechaza fechas futuras y personas inactivas', async () => {
    const id = await person('c');
    await expect(captureContingency(input([{ employee_id: id, in: '09:00' }], { work_date: addDays(DAY, 30) }), file, userId, client)).rejects.toMatchObject({ code: 'ATTENDANCE_INVALID' });
    await client.query('UPDATE public.employees SET is_active = FALSE WHERE id = $1', [id]);
    await expect(captureContingency(input([{ employee_id: id, in: '09:00' }]), file, userId, client)).rejects.toThrow(/activa/);
  });

  it('la captura no se altera', async () => {
    const id = await person('d');
    await captureContingency(input([{ employee_id: id, in: '09:00' }]), file, userId, client);
    await expect(client.query("UPDATE attendance.contingencies SET reason = 'otro motivo'")).rejects.toThrow(/evidencia/);
  });
});
