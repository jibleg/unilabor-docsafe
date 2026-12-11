import { describe, expect, it } from 'vitest';
import { displayToIso, isWithinRange, isoToDisplay, maskDateInput, monthGrid, toIsoDate } from './dateInput';

describe('dateInput', () => {
  it('pone las diagonales mientras se escribe', () => {
    expect(maskDateInput('1')).toBe('1');
    expect(maskDateInput('111')).toBe('11/1');
    expect(maskDateInput('11122026')).toBe('11/12/2026');
    expect(maskDateInput('11/12/2026999')).toBe('11/12/2026');
    expect(maskDateInput('ab11-12')).toBe('11/12');
  });

  it('convierte DD/MM/AAAA a ISO solo si la fecha existe', () => {
    expect(displayToIso('11/12/2026')).toBe('2026-12-11');
    expect(displayToIso('29/02/2028')).toBe('2028-02-29');
    expect(displayToIso('29/02/2027')).toBeNull();
    expect(displayToIso('31/04/2026')).toBeNull();
    expect(displayToIso('00/01/2026')).toBeNull();
    expect(displayToIso('1/12/2026')).toBeNull();
  });

  it('muestra ISO como DD/MM/AAAA', () => {
    expect(isoToDisplay('2026-12-01')).toBe('01/12/2026');
    expect(isoToDisplay('')).toBe('');
    expect(isoToDisplay('2026-13-01')).toBe('');
  });

  it('usa hora local, no UTC', () => {
    expect(toIsoDate(new Date(2026, 11, 11, 23, 30))).toBe('2026-12-11');
  });

  it('respeta el rango', () => {
    expect(isWithinRange('2026-12-11', undefined, '2026-12-11')).toBe(true);
    expect(isWithinRange('2026-12-12', undefined, '2026-12-11')).toBe(false);
    expect(isWithinRange('2026-01-01', '2026-02-01')).toBe(false);
  });

  it('arma 6 semanas empezando en lunes', () => {
    const grid = monthGrid(2026, 11); // diciembre 2026 empieza en martes
    expect(grid).toHaveLength(42);
    expect(grid[0]).toEqual({ iso: '2026-11-30', day: 30, inMonth: false });
    expect(grid[1]).toEqual({ iso: '2026-12-01', day: 1, inMonth: true });
  });
});
