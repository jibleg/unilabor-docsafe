import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pool from './db';
import { DB_SESSION_TIMEZONE, sqlTimeZone } from './db-timezone';

describe('sqlTimeZone', () => {
  it('el centro de Mexico usa desfase fijo; las demas zonas no cambian', () => {
    expect(sqlTimeZone('America/Mexico_City')).toBe('Etc/GMT+6');
    expect(sqlTimeZone('America/Cancun')).toBe('America/Cancun');
  });

  it('coincide con la hora de Node en verano y en invierno', () => {
    for (const iso of ['2026-07-01T12:00:00Z', '2026-12-01T12:00:00Z']) {
      const at = (timeZone: string) => new Date(iso).toLocaleString('es-MX', { timeZone });
      expect(at(DB_SESSION_TIMEZONE)).toBe(at('America/Mexico_City'));
    }
  });
});

/** Contra la BD LOCAL (solo lectura). */
describe('sesion de la BD', () => {
  let ready = false;
  beforeAll(async () => {
    ready = await pool.query('SELECT 1').then(() => true, () => false);
  });
  afterAll(async () => {
    await pool.end().catch(() => undefined);
  });

  it('las conversiones implicitas no aplican horario de verano', async (ctx) => {
    if (!ready) return ctx.skip();
    const { rows } = await pool.query(
      `SELECT current_setting('TimeZone') AS zone,
              ('2026-07-02 05:30Z'::timestamptz)::date::text AS day,
              ('2026-07-01 23:30'::timestamptz AT TIME ZONE 'UTC')::text AS utc`,
    );
    expect(rows[0]).toEqual({ zone: DB_SESSION_TIMEZONE, day: '2026-07-01', utc: '2026-07-02 05:30:00' });
  });
});
