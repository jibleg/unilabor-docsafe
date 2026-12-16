import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import pool from '../../config/db';
import { recalculateRange } from './day-recalculation.service';
import { deleteBiometricsIn, listRetention } from './retention.service';

/** Contra la BD LOCAL, en una transaccion que se revierte; las fotos van a una carpeta temporal. */
describe('baja y conservacion', () => {
  let ready = false;
  let client: PoolClient;
  let userId: string;
  let employeeId: number;
  let dir: string;

  beforeAll(async () => {
    ready = await pool.query('SELECT 1 FROM attendance.biometric_deletions LIMIT 1').then(() => true, () => false);
  });
  afterAll(async () => {
    await pool.end().catch(() => undefined);
  });
  beforeEach(async (ctx) => {
    if (!ready) return ctx.skip();
    dir = await mkdtemp(path.join(os.tmpdir(), 'rostros-'));
    vi.stubEnv('DIRECTORY_UPLOAD_ATTENDANCE_FACES', dir);
    client = await pool.connect();
    await client.query('BEGIN');
    userId = (await client.query('SELECT id FROM public.users LIMIT 1')).rows[0].id;
    const code = `T-${Date.now()}`;
    employeeId = Number((await client.query(
      `INSERT INTO public.employees (employee_code, full_name, email, branch_id, is_active, hire_date)
       SELECT $1, 'Prueba de baja', $2, b.id, TRUE, DATE '2020-01-01' FROM public.helpdesk_asset_units b ORDER BY b.id LIMIT 1 RETURNING id`,
      [code, `${code}@test.local`],
    )).rows[0].id);
    await client.query(
      'INSERT INTO attendance.employee_profiles (employee_id, is_enabled, device_employee_number, face_photo_path) VALUES ($1, TRUE, $2, $3)',
      [employeeId, String(Date.now()).slice(-9), `${employeeId}/b.jpg`],
    );
    await mkdir(path.join(dir, String(employeeId)));
    await writeFile(path.join(dir, String(employeeId), 'a.jpg'), 'uno');
    await writeFile(path.join(dir, String(employeeId), 'b.jpg'), 'dos');
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    if (dir) await rm(dir, { recursive: true, force: true });
    if (!client) return;
    await client.query('ROLLBACK');
    client.release();
  });

  const setActive = (active: boolean) => client.query('UPDATE public.employees SET is_active = $2 WHERE id = $1', [employeeId, active]);
  const profile = async () =>
    (await client.query(
      `SELECT is_enabled, terminated_on = CURRENT_DATE AS today, tracked_until = CURRENT_DATE AS tracked, terminated_on, face_photo_path
         FROM attendance.employee_profiles WHERE employee_id = $1`, [employeeId])).rows[0];
  const stateOf = async () => (await listRetention(client)).rows.find((row) => row.employee_id === employeeId)?.state;
  const backdate = () => client.query("UPDATE attendance.employee_profiles SET terminated_on = DATE '2026-01-31', tracked_until = DATE '2026-01-31' WHERE employee_id = $1", [employeeId]);

  it('la baja desactiva el registro; el reingreso limpia la fecha y no lo habilita solo', async () => {
    expect(await stateOf()).toBeUndefined();
    await setActive(false);
    expect(await profile()).toMatchObject({ is_enabled: false, today: true, tracked: true });
    expect(await stateOf()).toBe('waiting');
    await setActive(true);
    expect(await profile()).toMatchObject({ is_enabled: false, terminated_on: null });
  });

  it('sus dias se siguen calculando solo hasta la baja', async () => {
    await setActive(false);
    await backdate();
    await recalculateRange({ from: '2026-01-29', to: '2026-02-03', employeeIds: [employeeId] }, { client });
    const { rows } = await client.query('SELECT work_date::text AS d FROM attendance.daily_results WHERE employee_id = $1 ORDER BY 1', [employeeId]);
    expect(rows.map((row) => row.d)).toEqual(['2026-01-29', '2026-01-30', '2026-01-31']);
  });

  it('elimina solo con el plazo cumplido y fuera del reloj, con constancia que no se altera', async () => {
    const remove = () => deleteBiometricsIn(client, employeeId, 'Plazo cumplido', userId);
    await expect(remove()).rejects.toMatchObject({ code: 'ATTENDANCE_NOT_FOUND' });
    await setActive(false);
    await expect(remove()).rejects.toThrow(/plazo/);
    await backdate();
    await client.query(
      `INSERT INTO attendance.employee_device_branches (employee_id, branch_id, synced_number, sync_status)
       SELECT id, branch_id, '555', 'pending' FROM public.employees WHERE id = $1`, [employeeId]);
    await expect(remove()).rejects.toThrow(/reloj/);
    await client.query('UPDATE attendance.employee_device_branches SET synced_number = NULL WHERE employee_id = $1', [employeeId]);

    expect(await remove()).toMatchObject({ state: 'deleted' });
    expect((await readdir(dir))).toEqual([]);
    expect((await profile()).face_photo_path).toBeNull();
    await expect(remove()).rejects.toThrow(/ya se eliminaron/);
    expect((await client.query('SELECT face_files FROM attendance.biometric_deletions WHERE employee_id = $1', [employeeId])).rows).toEqual([{ face_files: 2 }]);
    await expect(client.query('DELETE FROM attendance.biometric_deletions WHERE employee_id = $1', [employeeId])).rejects.toThrow(/evidencia/);
  });
});
