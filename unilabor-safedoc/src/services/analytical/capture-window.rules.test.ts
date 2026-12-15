import { describe, expect, it } from 'vitest';
import { setCaptureWindowsSchema } from '../../schemas/analytical/capture-window.schema';
import { instantLabel, windowSessions, windowStatus, type ExtensionInfo } from './capture-window.rules';

const rule = { schedule_mode: 'CONTINUOUS' as const, open_day: 5, open_time: '09:00', close_day: 10, close_time: '15:00' };
// El centro de Mexico es UTC-6 todo el año.
const at = (iso: string) => new Date(`${iso}-06:00`);

describe('periodo de captura', () => {
  it('el mes evaluado se captura al mes siguiente, tambien en cambio de año', () => {
    expect(windowSessions(rule, '2026-11')).toEqual([{ opens_at: at('2026-12-05T09:00'), closes_at: at('2026-12-10T15:00') }]);
    expect(windowSessions(rule, '2026-12')[0]!.opens_at).toEqual(at('2027-01-05T09:00'));
  });

  it('abre a la hora exacta y cierra a la hora exacta', () => {
    const state = (iso: string) => windowStatus(rule, null, '2026-11', at(iso))?.state;
    expect(state('2026-12-05T08:59:59')).toBe('UPCOMING');
    expect(state('2026-12-05T09:00:00')).toBe('OPEN');
    expect(state('2026-12-10T14:59:59')).toBe('OPEN');
    expect(state('2026-12-10T15:00:00')).toBe('CLOSED');
  });

  it('continuo incluye la noche; diario solo abre entre las dos horas de cada dia', () => {
    const daily = { ...rule, schedule_mode: 'DAILY' as const };
    const status = (r: typeof rule | typeof daily, iso: string) => windowStatus(r, null, '2026-11', at(iso))!;
    expect(status(rule, '2026-12-07T23:00').state).toBe('OPEN');
    expect(status(daily, '2026-12-07T12:00')).toMatchObject({
      state: 'OPEN',
      closes_at: at('2026-12-07T15:00'),
      period_closes_at: at('2026-12-10T15:00'),
    });
    expect(status(daily, '2026-12-07T15:00')).toMatchObject({ state: 'UPCOMING', opens_at: at('2026-12-08T09:00') });
    expect(status(daily, '2026-12-05T08:00')).toMatchObject({ state: 'UPCOMING', opens_at: at('2026-12-05T09:00') });
    expect(status(daily, '2026-12-10T15:00')).toMatchObject({ state: 'CLOSED', closes_at: at('2026-12-10T15:00') });
  });

  it('sin periodo no hay restriccion', () => {
    expect(windowStatus(null, null, '2026-11', new Date())).toBeNull();
  });

  it('la apertura extraordinaria abre fuera del periodo y vence', () => {
    const extension: ExtensionInfo = { id: 1, closes_at: at('2026-12-16T12:00'), reason: 'x', opened_by_name: null };
    expect(windowStatus(rule, extension, '2026-11', at('2026-12-15T12:00'))).toMatchObject({ state: 'OPEN', extension: { id: 1 } });
    expect(windowStatus(rule, extension, '2026-11', at('2026-12-16T12:00'))).toMatchObject({ state: 'CLOSED', extension: null });
  });

  it('escribe la fecha en hora del centro', () => {
    expect(instantLabel(at('2026-12-10T15:00'))).toMatch(/^10 dic\.? 2026, 15:00$/);
  });

  it('rechaza cierres anteriores a la apertura y dias que no existen en todos los meses', () => {
    const ok = (window: unknown) => setCaptureWindowsSchema.safeParse({ branch_analyte_ids: [1], window }).success;
    expect(ok(rule)).toBe(true);
    expect(ok(null)).toBe(true);
    expect(ok({ ...rule, close_day: 5, close_time: '09:00' })).toBe(false);
    expect(ok({ ...rule, close_day: 4 })).toBe(false);
    expect(ok({ ...rule, close_day: 31 })).toBe(false);
    expect(ok({ ...rule, open_time: '24:00' })).toBe(false);
    // Continuo puede abrir de noche y cerrar de mañana otro dia; diario necesita el horario dentro del mismo dia.
    const overnight = { ...rule, open_time: '22:00', close_time: '06:00' };
    expect(ok(overnight)).toBe(true);
    expect(ok({ ...overnight, schedule_mode: 'DAILY' })).toBe(false);
    expect(ok({ ...rule, schedule_mode: 'DAILY', close_day: 5 })).toBe(true);
  });

  it('sin tipo de horario queda continuo', () => {
    const { schedule_mode: _mode, ...legacy } = rule;
    const parsed = setCaptureWindowsSchema.parse({ branch_analyte_ids: [1], window: legacy });
    expect(parsed.window?.schedule_mode).toBe('CONTINUOUS');
  });
});
