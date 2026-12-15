import { describe, expect, it } from 'vitest';
import { captureMonthOf, instantLabel, isCaptureOpen, ruleError } from './windowFormat';

const rule = { schedule_mode: 'CONTINUOUS' as const, open_day: 5, open_time: '09:00', close_day: 10, close_time: '15:00' };

describe('periodo de captura', () => {
  it('el mes se captura al mes siguiente, también en cambio de año', () => {
    expect(captureMonthOf('2026-11')).toBe('2026-12');
    expect(captureMonthOf('2026-12')).toBe('2027-01');
  });

  it('valida el orden y los días', () => {
    expect(ruleError(rule)).toBeNull();
    expect(ruleError({ ...rule, close_day: 5, close_time: '09:00' })).toMatch(/posterior/);
    expect(ruleError({ ...rule, close_day: 5, close_time: '09:01' })).toBeNull();
    expect(ruleError({ ...rule, close_day: 4 })).toMatch(/anterior/);
    const overnight = { ...rule, open_time: '22:00', close_time: '06:00' };
    expect(ruleError(overnight)).toBeNull();
    expect(ruleError({ ...overnight, schedule_mode: 'DAILY' })).toMatch(/posterior/);
    expect(ruleError({ ...rule, close_day: 31 })).toMatch(/1 al 28/);
    expect(ruleError({ ...rule, open_time: '' })).toMatch(/hora/);
  });

  it('muestra la hora del centro de México', () => {
    expect(instantLabel('2026-12-10T21:00:00Z')).toMatch(/^10 dic\.? 2026, 15:00$/);
  });

  it('sin periodo se puede capturar; cerrado o en firma, no', () => {
    const status = { state: 'CLOSED' as const, opens_at: '', closes_at: '', period_closes_at: '', extension: null };
    expect(isCaptureOpen({ locked: false, window: null })).toBe(true);
    expect(isCaptureOpen({ locked: true, window: null })).toBe(false);
    expect(isCaptureOpen({ locked: false, window: status })).toBe(false);
    expect(isCaptureOpen({ locked: false, window: { ...status, state: 'OPEN' } })).toBe(true);
  });
});
