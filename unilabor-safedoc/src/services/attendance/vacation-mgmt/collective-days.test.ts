import { describe, expect, it } from 'vitest';
import { classifyCollectiveDay, isFixedByRh } from './collective-days.service';

describe('classifyCollectiveDay', () => {
  const base = { date: '2027-03-25', working: true, granted: false };

  it('sin un año de servicio: descanso concedido; con un año: descuenta', () => {
    expect(classifyCollectiveDay({ ...base, hireDate: '2026-06-09' })).toBe('no_seniority');
    expect(classifyCollectiveDay({ ...base, hireDate: '2020-01-10' })).toBe('deducts');
  });
  it('libre fijado por RH (Excel): descuenta aunque no cumpla el año', () => {
    expect(classifyCollectiveDay({ ...base, hireDate: '2026-06-09', fixedByRh: true })).toBe('deducts');
  });
  it('el Excel no cambia los días que no labora ni los que otorga el DG', () => {
    expect(classifyCollectiveDay({ ...base, working: false, hireDate: '2026-06-09', fixedByRh: true })).toBe('not_working');
    expect(classifyCollectiveDay({ ...base, granted: true, hireDate: '2026-06-09', fixedByRh: true })).toBe('granted');
  });
  it('isFixedByRh ubica el semestre por la fecha', () => {
    const fixed = new Set(['7|2027|1']);
    expect(isFixedByRh(fixed, 7, '2027-03-27')).toBe(true);
    expect(isFixedByRh(fixed, 7, '2027-12-24')).toBe(false);
    expect(isFixedByRh(fixed, 8, '2027-03-27')).toBe(false);
  });
});
