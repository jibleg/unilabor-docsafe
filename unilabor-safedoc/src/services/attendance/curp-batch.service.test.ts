import type { PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pool from '../../config/db';
import { listCurpCandidates, saveCurps } from './curp-batch.service';
import { isValidCurp } from './identity';

/** CURP ficticia con digito verificador correcto. */
const fakeCurp = (day: string): string => {
  const base = `XEXX0101${day}HNEXXXA`;
  return Array.from({ length: 10 }, (_, digit) => `${base}${digit}`).find(isValidCurp)!;
};

/** Contra la BD LOCAL, en una transaccion que se revierte. */
describe('CURP en lote desde el expediente', () => {
  let ready = false;
  let client: PoolClient;
  let ids: number[];

  beforeAll(async () => {
    ready = await pool.query('SELECT curp FROM attendance.employee_profiles LIMIT 1').then(() => true, () => false);
  });
  afterAll(async () => {
    await pool.end().catch(() => undefined);
  });
  beforeEach(async (ctx) => {
    if (!ready) return ctx.skip();
    client = await pool.connect();
    await client.query('BEGIN');
    ids = [];
    for (let index = 0; index < 5; index += 1) {
      const code = `TC-${Date.now()}-${index}`;
      const { rows } = await client.query("INSERT INTO public.employees (employee_code, full_name, email) VALUES ($1, $1, $1 || '@test.local') RETURNING id::int AS id", [code]);
      ids.push(rows[0].id);
    }
  });
  afterEach(async () => {
    if (!client) return;
    await client.query('ROLLBACK');
    client.release();
  });

  it('guarda las validas, explica las demas y no reemplaza la ya capturada', async () => {
    const [ok, invalidId, already, twinA, twinB] = ids as [number, number, number, number, number];
    const original = fakeCurp('09');
    await client.query('INSERT INTO attendance.employee_profiles (employee_id, curp) VALUES ($1, $2)', [already, original]);
    const result = await saveCurps(
      [
        { employee_id: ok, curp: fakeCurp('01') },
        { employee_id: invalidId, curp: 'NO-ES-CURP' },
        { employee_id: already, curp: fakeCurp('02') },
        { employee_id: twinA, curp: fakeCurp('03') },
        { employee_id: twinB, curp: fakeCurp('03') },
      ],
      client,
    );
    expect(result.saved).toEqual([ok]);
    expect(result.failed.map((row) => row.employee_id).sort((a, b) => a - b)).toEqual([invalidId, already, twinA, twinB]);
    const { rows } = await client.query('SELECT curp FROM attendance.employee_profiles WHERE employee_id = $1', [already]);
    expect(rows[0].curp).toBe(original);
    expect((await saveCurps([{ employee_id: twinA, curp: original }], client)).failed[0]?.message).toContain('otro colaborador');
  });

  it('propone solo activos sin CURP, con su constancia vigente si la hay', async () => {
    const [plain, withCurp, inactive] = ids as [number, number, number];
    await client.query('INSERT INTO attendance.employee_profiles (employee_id, curp) VALUES ($1, $2)', [withCurp, fakeCurp('05')]);
    await client.query('UPDATE public.employees SET is_active = FALSE WHERE id = $1', [inactive]);
    const list = await listCurpCandidates(client);
    expect(list.find((row) => row.employee_id === plain)).toMatchObject({ document_id: null });
    expect(list.some((row) => row.employee_id === withCurp || row.employee_id === inactive)).toBe(false);
  });
});
