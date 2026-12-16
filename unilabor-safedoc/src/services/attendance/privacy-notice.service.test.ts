import fs from 'fs';
import type { PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import pool from '../../config/db';
import { assertNoticeSigned, getNoticeAdminView, getPendingNotice, publishNotice, setNoticeEnforcement, signNotice, withdrawNotice } from './privacy-notice.service';
import { submitRequest } from './vacation-mgmt/requests.service';

/** Contra la BD LOCAL, en una transaccion que se revierte. Nunca escribe la firma en disco. */
describe('aviso de privacidad', () => {
  let ready = false;
  let client: PoolClient;
  let userId: string;
  let employeeId: number;
  const png = Buffer.alloc(200, 7);
  const body = 'Texto del aviso. '.repeat(10);

  beforeAll(async () => {
    ready = await pool.query('SELECT 1 FROM attendance.privacy_notices LIMIT 1').then(() => true, () => false);
  });
  afterAll(async () => {
    await pool.end().catch(() => undefined);
  });
  beforeEach(async (ctx) => {
    if (!ready) return ctx.skip();
    vi.spyOn(fs, 'writeFileSync').mockImplementation(() => undefined);
    vi.spyOn(fs, 'mkdirSync').mockImplementation(() => undefined);
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('UPDATE attendance.privacy_notices SET withdrawn_at = NOW() WHERE withdrawn_at IS NULL');
    const { rows } = await client.query('SELECT id::int AS id, user_id FROM public.employees WHERE is_active AND user_id IS NOT NULL ORDER BY id LIMIT 1');
    employeeId = rows[0].id;
    userId = rows[0].user_id;
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    if (!client) return;
    await client.query('ROLLBACK');
    client.release();
  });

  const publish = (text = body, enforcedFrom: string | null = '2026-01-01') =>
    publishNotice({ title: 'Aviso de privacidad', body: text, enforcedFrom, userId }, client);
  const dayFromToday = async (days: number): Promise<string> =>
    (await client.query<{ d: string }>('SELECT (CURRENT_DATE + $1::int)::text AS d', [days])).rows[0]!.d;
  const sign = (noticeId: number) => signNotice({ noticeId, employeeId, userId, signaturePng: png, ip: null }, client);

  it('sin aviso vigente no hay candado', async () => {
    expect(await getPendingNotice(employeeId, client)).toBeNull();
    await expect(assertNoticeSigned(employeeId, client)).resolves.toBeUndefined();
    expect(await getNoticeAdminView(client)).toMatchObject({ current: null, employees: [] });
  });

  it('bloquea hasta firmar y la firma no se duplica', async () => {
    const notice = await publish();
    await expect(assertNoticeSigned(employeeId, client)).rejects.toMatchObject({ code: 'ATTENDANCE_CONFLICT' });
    expect(await sign(notice.id)).toEqual({ version: notice.version, created: true });
    expect(await sign(notice.id)).toEqual({ version: notice.version, created: false });
    await expect(assertNoticeSigned(employeeId, client)).resolves.toBeUndefined();
    const view = await getNoticeAdminView(client);
    expect(view.versions[0]).toMatchObject({ version: notice.version, signed_count: 1 });
    expect(view.employees.filter((item) => item.signed_at).map((item) => item.employee_id)).toEqual([employeeId]);
  });

  it('el bloqueo aplica desde su fecha y RH puede moverlo o quitarlo', async () => {
    await publish(body, await dayFromToday(1));
    expect(await getPendingNotice(employeeId, client)).toMatchObject({ enforced: false, enforced_from: await dayFromToday(1) });
    await expect(assertNoticeSigned(employeeId, client)).resolves.toBeUndefined();
    await setNoticeEnforcement(await dayFromToday(0), client);
    await expect(assertNoticeSigned(employeeId, client)).rejects.toMatchObject({ code: 'ATTENDANCE_CONFLICT' });
    await setNoticeEnforcement(null, client);
    expect(await getPendingNotice(employeeId, client)).toMatchObject({ enforced: false, enforced_from: null });
    await expect(assertNoticeSigned(employeeId, client)).resolves.toBeUndefined();
  });

  it('una version nueva vuelve a pedir firma y no acepta la anterior', async () => {
    const first = await publish();
    await sign(first.id);
    await expect(publish()).rejects.toMatchObject({ code: 'ATTENDANCE_CONFLICT' });
    const second = await publish(`${body} Cambio.`);
    expect(second.version).toBe(first.version + 1);
    await expect(sign(first.id)).rejects.toMatchObject({ code: 'ATTENDANCE_CONFLICT' });
    expect((await getPendingNotice(employeeId, client))?.id).toBe(second.id);
  });

  it('retirar el aviso quita el candado y conserva las firmas', async () => {
    const notice = await publish();
    await sign(notice.id);
    await withdrawNotice(userId, client);
    expect(await getPendingNotice(employeeId, client)).toBeNull();
    expect((await getNoticeAdminView(client)).versions[0]?.signed_count).toBe(1);
    await expect(withdrawNotice(userId, client)).rejects.toMatchObject({ code: 'ATTENDANCE_NOT_FOUND' });
  });

  it.each([
    ['cambiar el texto', "UPDATE attendance.privacy_notices SET body = 'otro' WHERE withdrawn_at IS NULL"],
    ['borrar el aviso', 'DELETE FROM attendance.privacy_notices WHERE withdrawn_at IS NULL'],
    ['cambiar una firma', 'UPDATE attendance.privacy_notice_signatures SET signed_at = NOW()'],
    ['borrar una firma', 'DELETE FROM attendance.privacy_notice_signatures'],
  ])('la base impide %s', async (_name, sql) => {
    await sign((await publish()).id);
    await expect(client.query(sql)).rejects.toThrow(/privacy_notice/);
  });

  describe('submitRequest', () => {
    const submit = (onBehalf: boolean) => {
      // submitRequest abre su transaccion: se le presta el cliente de la prueba, sin BEGIN/COMMIT reales.
      const query = ((text: string, values?: unknown[]) =>
        /^(BEGIN|COMMIT|ROLLBACK)$/.test(text) ? Promise.resolve({ rows: [] }) : client.query(text, values)) as PoolClient['query'];
      // pool.query llama a connect con callback: esa via sigue siendo la real.
      const connect = pool.connect.bind(pool) as (callback?: unknown) => unknown;
      vi.spyOn(pool, 'connect').mockImplementation(((callback?: unknown) =>
        callback ? connect(callback) : Promise.resolve({ query, release: () => undefined })) as never);
      return submitRequest({ employeeId, kind: 'request', addDays: [], removeDays: [], signaturePng: png, userId, onBehalf });
    };

    it('rechaza al colaborador sin firma', async () => {
      await publish();
      await expect(submit(false)).rejects.toMatchObject({ details: { privacy_notice: 'pending' } });
    });
    it('con firma pasa a la revision normal; la captura de RH no lleva candado', async () => {
      const notice = await publish();
      // Sin dias la solicitud se rechaza despues, por sus propias reglas.
      await expect(submit(true)).rejects.not.toMatchObject({ details: { privacy_notice: 'pending' } });
      await sign(notice.id);
      await expect(submit(false)).rejects.not.toMatchObject({ details: { privacy_notice: 'pending' } });
    });
  });
});
