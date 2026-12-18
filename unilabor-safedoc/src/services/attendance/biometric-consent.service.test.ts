import fs from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import pool from '../../config/db';
import { getMyPrivacy, getMySignedNotice, grantConsentIn, withdrawConsentIn } from './biometric-consent.service';
import { reconcileRows } from './device-reconcile.service';
import { getAttendanceEmployee } from './employee-profiles.service';
import { assertBiometricsAllowed, publishNotice, signNotice } from './privacy-notice.service';

/** Contra la BD LOCAL, en una transaccion que se revierte; fotos y firmas van a carpetas temporales o no se escriben. */
describe('consentimiento biometrico de un activo', () => {
  let agent: { id: number; branch: number } | null = null;
  let client: PoolClient;
  let userId: string;
  let employeeId: number;
  let dir: string;
  const png = Buffer.alloc(200, 7);
  const number = String(Date.now()).slice(-9);

  beforeAll(async () => {
    const ready = await pool.query('SELECT 1 FROM attendance.biometric_consent_events LIMIT 1').then(() => true, () => false);
    const { rows } = ready ? await pool.query('SELECT id::int AS id, branch_id::int AS branch FROM attendance.agents WHERE is_active ORDER BY id LIMIT 1') : { rows: [] };
    agent = rows[0] ?? null;
  });
  afterAll(async () => {
    await pool.end().catch(() => undefined);
  });
  beforeEach(async (ctx) => {
    if (!agent) return ctx.skip();
    dir = await mkdtemp(path.join(os.tmpdir(), 'rostros-'));
    vi.stubEnv('DIRECTORY_UPLOAD_ATTENDANCE_FACES', dir);
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('UPDATE attendance.privacy_notices SET withdrawn_at = NOW() WHERE withdrawn_at IS NULL');
    userId = (await client.query('SELECT id FROM public.users LIMIT 1')).rows[0].id;
    const code = `T-${Date.now()}`;
    employeeId = Number((await client.query(
      `INSERT INTO public.employees (employee_code, full_name, email, branch_id, is_active) VALUES ($1, 'Prueba de consentimiento', $2, $3, TRUE) RETURNING id`,
      [code, `${code}@test.local`, agent.branch],
    )).rows[0].id);
    await client.query(
      'INSERT INTO attendance.employee_profiles (employee_id, is_enabled, device_employee_number, face_photo_path) VALUES ($1, TRUE, $2, $3)',
      [employeeId, number, `${employeeId}/b.jpg`],
    );
    await client.query(
      `INSERT INTO attendance.employee_device_branches (employee_id, branch_id, synced_number, sync_status, face_sync_status) VALUES ($1, $2, $3, 'synced', 'synced')`,
      [employeeId, agent.branch, number],
    );
    await mkdir(path.join(dir, String(employeeId)));
    await writeFile(path.join(dir, String(employeeId), 'a.jpg'), 'uno');
    await writeFile(path.join(dir, String(employeeId), 'b.jpg'), 'dos');
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    if (dir) await rm(dir, { recursive: true, force: true });
    if (!client) return;
    await client.query('ROLLBACK');
    client.release();
  });

  const withdraw = () => withdrawConsentIn(client, employeeId, 'Solicitud por escrito', userId);
  const sync = () => reconcileRows(client, agent!.id, agent!.branch, { all: false, auto: true, userId: null, employeeIds: [employeeId] });
  const openOrders = async () =>
    (await client.query("SELECT order_type FROM attendance.agent_orders WHERE employee_id = $1 AND order_status = 'pending' ORDER BY id", [employeeId])).rows.map((row) => row.order_type);
  const order = (type: string) =>
    client.query("INSERT INTO attendance.agent_orders (agent_id, employee_id, order_type, payload) VALUES ($1, $2, $3, '{}')", [agent!.id, employeeId, type]);
  const sign = async () => {
    const notice = await publishNotice({ title: 'Aviso', body: 'Texto del aviso. '.repeat(10), enforcedFrom: null, userId }, client);
    await signNotice({ noticeId: notice.id, employeeId, userId, signaturePng: png, ip: null }, client);
    return notice;
  };
  const grant = () => grantConsentIn({ employeeId, userId, signaturePng: png, ip: null }, client);

  it('lo que checo con su rostro antes del retiro ya no cuenta como metodo al volver a autorizar', async () => {
    const methods = async () => (await getAttendanceEmployee(employeeId, client)).biometrics;
    await client.query("INSERT INTO attendance.agent_orders (agent_id, employee_id, order_type, payload, order_status, finished_at) VALUES ($1, $2, 'enroll_fingerprint', '{}', 'done', NOW() - INTERVAL '1 day')", [agent!.id, employeeId]);
    expect(await methods()).toEqual({ fingerprint: true, face: true });
    await withdraw();
    await client.query('UPDATE attendance.employee_profiles SET biometrics_withdrawn_at = NULL WHERE employee_id = $1', [employeeId]);
    expect(await methods()).toEqual({ fingerprint: false, face: false });
  });

  it('el retiro elimina su foto, cancela lo pendiente y lo quita del reloj sin deshabilitarlo', async () => {
    await order('upload_face');
    await withdraw();
    expect(await readdir(dir)).toEqual([]);
    expect(await openOrders()).toEqual([]);
    expect(await sync()).toMatchObject({ queued_remove: 1, queued_sync: 0 });
    expect(await openOrders()).toEqual(['remove_person']);
    expect(await getAttendanceEmployee(employeeId, client)).toMatchObject({
      is_enabled: true, has_face_photo: false, device_sync_status: 'pending', biometrics: { face: false, fingerprint: false },
    });
    await expect(assertBiometricsAllowed(employeeId, client)).rejects.toThrow(/retiró su consentimiento/);
    await expect(withdraw()).rejects.toThrow(/ya está retirado/);
  });

  it('ya fuera del reloj, no se vuelve a dar de alta solo', async () => {
    await withdraw();
    await client.query('UPDATE attendance.employee_device_branches SET synced_number = NULL WHERE employee_id = $1', [employeeId]);
    await sync();
    expect(await sync()).toMatchObject({ queued: 0 });
    expect(await openOrders()).toEqual([]);
    expect(await getAttendanceEmployee(employeeId, client)).toMatchObject({ device_sync_status: 'not_applicable' });
  });

  it('solo su firma sobre el aviso vigente lo vuelve a autorizar', async () => {
    vi.spyOn(fs, 'writeFileSync').mockImplementation(() => undefined);
    vi.spyOn(fs, 'mkdirSync').mockImplementation(() => undefined);
    await withdraw();
    await expect(grant()).rejects.toThrow(/firma el aviso/);
    const notice = await sign();
    expect((await getMyPrivacy(employeeId, client)).biometrics_withdrawn_at).not.toBeNull();
    await grant();
    expect(await getMyPrivacy(employeeId, client)).toMatchObject({ biometrics_withdrawn_at: null });
    await expect(assertBiometricsAllowed(employeeId, client)).resolves.toBeUndefined();
    await expect(grant()).rejects.toThrow(/ya está vigente/);
    const { rows } = await client.query('SELECT event, face_files, notice_id::int AS notice_id FROM attendance.biometric_consent_events WHERE employee_id = $1 ORDER BY id', [employeeId]);
    expect(rows).toEqual([{ event: 'withdrawn', face_files: 2, notice_id: null }, { event: 'granted', face_files: null, notice_id: notice.id }]);
    await expect(client.query('DELETE FROM attendance.biometric_consent_events WHERE employee_id = $1', [employeeId])).rejects.toThrow(/evidencia/);
  });

  it('puede volver a leer el aviso que firmo, aunque RH lo retire', async () => {
    vi.spyOn(fs, 'writeFileSync').mockImplementation(() => undefined);
    vi.spyOn(fs, 'mkdirSync').mockImplementation(() => undefined);
    expect(await getMyPrivacy(employeeId, client)).toEqual({ signed_at: null, biometrics_withdrawn_at: null });
    await expect(getMySignedNotice(employeeId, client)).rejects.toMatchObject({ code: 'ATTENDANCE_NOT_FOUND' });
    const notice = await sign();
    expect(await getMySignedNotice(employeeId, client)).toMatchObject({ id: notice.id, body: notice.body, is_current: true });
    await client.query('UPDATE attendance.privacy_notices SET withdrawn_at = NOW() WHERE id = $1', [notice.id]);
    expect(await getMySignedNotice(employeeId, client)).toMatchObject({ id: notice.id, is_current: false });
  });

  it('a una baja le aplica el plazo de conservacion, no el retiro', async () => {
    await client.query('UPDATE public.employees SET is_active = FALSE WHERE id = $1', [employeeId]);
    await expect(withdraw()).rejects.toThrow(/causó baja/);
    expect(await readdir(path.join(dir, String(employeeId)))).toHaveLength(2);
  });
});
