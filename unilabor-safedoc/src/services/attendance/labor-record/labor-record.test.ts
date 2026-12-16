import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest';
import pool from '../../../config/db';
import { recalculateRange } from '../day-recalculation.service';
import { DEFAULT_ATTENDANCE_SETTINGS } from '../engine/settings';
import { previewLaborRecord, toLocalIso } from './data.service';
import { emitLaborRecord, readLaborRecordFile, verifyLaborRecord } from './exports.service';
import { csvCell } from './formats';
import { seal, sealMatches } from './seal';

/** Contra la BD LOCAL, en transaccion con ROLLBACK; los archivos van a un directorio temporal. */
let available = false;
let userId = '';
let client: PoolClient;
let directory = '';

beforeAll(async () => {
  process.env.JWT_SECRET ??= 'secreto-de-prueba';
  directory = mkdtempSync(path.join(os.tmpdir(), 'labor-record-'));
  process.env.DIRECTORY_UPLOAD_ATTENDANCE_RECORDS = directory;
  try {
    const { rows } = await pool.query(`SELECT to_regclass('attendance.labor_record_exports') IS NOT NULL AS ok, (SELECT id FROM public.users WHERE is_active LIMIT 1) AS user_id`);
    available = Boolean(rows[0]?.ok && rows[0]?.user_id);
    userId = rows[0]?.user_id;
  } catch {
    available = false;
  }
});
afterAll(async () => {
  rmSync(directory, { recursive: true, force: true });
  await pool.end().catch(() => undefined);
});
beforeEach(async (ctx) => {
  if (!available && ctx.task.name.startsWith('BD:')) return ctx.skip();
  if (!available) return;
  client = await pool.connect();
  await client.query('BEGIN');
});
afterEach(async () => {
  if (!client) return;
  await client.query('ROLLBACK');
  client.release();
});

const one = async (sql: string, values: unknown[]): Promise<number> => Number((await client.query(sql, values)).rows[0].id);
const punch = (employeeId: number, at: string) =>
  client.query(
    `INSERT INTO attendance.punches (employee_id, source, punched_at, verification_method, manual_justification, registered_by_user_id)
     VALUES ($1, 'manual', $2, 'manual', 'prueba automatizada', $3)`,
    [employeeId, `${at}-06:00`, userId],
  );

const scenario = async () => {
  const stamp = Date.now();
  const employee = await one(`INSERT INTO public.employees (employee_code, full_name, email, position) VALUES ($1, 'ÁLVAREZ Niño, José "Pepe"', $2, 'Químico') RETURNING id`, [`T-${stamp}`, `t${stamp}@test.local`]);
  await client.query(`INSERT INTO attendance.employee_profiles (employee_id, is_enabled, curp) VALUES ($1, TRUE, 'BEML920313HMCLNS09')`, [employee]);
  const employer = await one(`INSERT INTO attendance.employers (person_type, legal_name, tax_id) VALUES ('company', 'Prueba SA de CV', $1) RETURNING id`, [`ZZZ${String(stamp).slice(-9)}`]);
  await client.query(`INSERT INTO attendance.employee_employers (employee_id, employer_id, start_date) VALUES ($1, $2, '2026-03-03')`, [employee, employer]);
  const shift = await one(`INSERT INTO attendance.shifts (name, start_time, end_time, break_minutes) VALUES ($1, '09:00', '18:00', 60) RETURNING id`, [`T ${stamp}`]);
  await client.query(`INSERT INTO attendance.shift_assignments (employee_id, shift_id, start_date, repeats_weekly, weekdays) VALUES ($1, $2, '2026-01-01', TRUE, '{1,2,3,4,5}')`, [employee, shift]);
  for (const day of ['2026-03-02', '2026-03-03', '2026-03-04']) {
    await punch(employee, `${day} 09:00`);
    await punch(employee, `${day} 18:00`);
  }
  const recalc = (origin: Parameters<typeof recalculateRange>[0]['origin']) =>
    recalculateRange({ from: '2026-03-02', to: '2026-03-04', employeeIds: [employee], ...(origin ? { origin } : {}) }, { client, settings: DEFAULT_ATTENDANCE_SETTINGS });
  await recalc({ cause: 'nightly' });
  // Correccion posterior: salio a las 20:00 y la extra quedo autorizada.
  await punch(employee, '2026-03-04 20:00');
  await client.query(
    `INSERT INTO attendance.incidents (employee_id, incident_type_id, start_date, end_date, hours, incident_status)
     SELECT $1, id, '2026-03-04', '2026-03-04', 2, 'authorized' FROM attendance.incident_types WHERE code = 'overtime'`, [employee]);
  await client.query(`UPDATE attendance.shifts SET exit_after_min = 240 WHERE id = $1`, [shift]);
  await recalc({ cause: 'incident', userId, note: 'Inventario, cierre' });
  return { employee, employer };
};

describe('registro de jornada', () => {
  it('BD: emite tres formatos con los mismos datos, solo del patrón, y detecta alteraciones', async () => {
    const { employer } = await scenario();
    const scope = { employerId: employer, from: '2026-03-01', to: '2026-03-04' };
    const preview = await previewLaborRecord(scope, client);
    expect(preview).toMatchObject({ people: 1, days: 2, overtime_hours: 2 });

    const record = await emitLaborRecord(scope, { id: userId, ip: null }, new Date('2026-12-16T18:00:00Z'), client);
    expect(record.folio).toMatch(/^RJ-2026-\d{5}$/);
    expect(record).toMatchObject({ people_count: 1, day_count: 2, employer_name: 'Prueba SA de CV' });

    const json = JSON.parse((await readLaborRecordFile(record.id, 'json', client)).content.toString('utf8'));
    const [person] = json.record.people;
    expect(person.days.map((day: { date: string }) => day.date)).toEqual(['2026-03-03', '2026-03-04']);
    expect(person).toMatchObject({ curp: 'BEML920313HMCLNS09', position: 'Químico' });
    expect(person.days[1]).toMatchObject({
      clock_in: '2026-03-04T09:00:00-06:00', clock_out: '2026-03-04T20:00:00-06:00', ordinary_hours: 8, overtime_hours: 2,
      corrections: [{ cause: 'Incidencia', note: 'Inventario, cierre', before: { horas_extra: 0 }, after: { horas_extra: 2 } }],
    });

    const csv = (await readLaborRecordFile(record.id, 'csv', client)).content;
    const lines = csv.toString('utf8').trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('"ÁLVAREZ Niño, José ""Pepe"""');
    expect(lines[2]).toContain(json.seal.value);

    for (const format of ['pdf', 'csv', 'json'] as const) {
      const { content } = await readLaborRecordFile(record.id, format, client);
      expect(await verifyLaborRecord(content, client)).toMatchObject({ status: 'valid', format, record: { folio: record.folio } });
    }
    expect(await verifyLaborRecord(Buffer.from(csv.toString('utf8').replace('2026-03-04T20:00', '2026-03-04T18:00')), client)).toMatchObject({ status: 'altered', record: { folio: record.folio } });
    expect(await verifyLaborRecord(Buffer.from('otra cosa'), client)).toEqual({ status: 'unknown', format: null, record: null });

    // Un archivo tocado en el disco no se entrega.
    const folder = (await readdir(path.join(directory, '2026')))[0]!;
    const file = path.join(directory, '2026', folder, `${record.folio}.csv`);
    writeFileSync(file, `${readFileSync(file, 'utf8')}x`);
    await expect(readLaborRecordFile(record.id, 'csv', client)).rejects.toMatchObject({ publicMessage: expect.stringContaining('no coincide') });

    const second = await emitLaborRecord(scope, { id: userId, ip: null }, new Date('2026-12-16T18:05:00Z'), client);
    expect(Number(second.folio.slice(-5))).toBe(Number(record.folio.slice(-5)) + 1);
  });

  it('el sello depende del contenido', () => {
    expect(sealMatches('a', seal('a'))).toBe(true);
    expect(sealMatches('b', seal('a'))).toBe(false);
  });

  it('fechas con desfase y celdas CSV seguras', () => {
    expect(toLocalIso(new Date('2027-07-01T14:01:00Z'), 'America/Mexico_City')).toBe('2027-07-01T08:01:00-06:00');
    expect(csvCell('=SUMA(A1)')).toBe("'=SUMA(A1)");
    expect(csvCell(-1)).toBe('-1');
  });
});
