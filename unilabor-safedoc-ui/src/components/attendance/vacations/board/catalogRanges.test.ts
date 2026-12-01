import { describe, expect, it } from 'vitest';
import type { CalendarMarkRow } from '../../../../types/vacations';
import { groupCatalogRanges } from './catalogRanges';

const mark = (id: number, date: string, over: Partial<CalendarMarkRow> = {}): CalendarMarkRow => ({
  id, date, kind: 'dg_blocked', label: 'Auditoria', positionKeys: null, branchIds: null, is_active: true, deductsVacation: true, updated_at: '', ...over,
});

describe('groupCatalogRanges', () => {
  it('separa dias colectivos seguidos si uno descuenta y otro no', () => {
    const ranges = groupCatalogRanges([
      mark(1, '2027-12-30', { kind: 'collective', label: 'Fin de año' }),
      mark(2, '2027-12-31', { kind: 'collective', label: 'Fin de año', deductsVacation: false }),
    ]);
    expect(ranges).toHaveLength(2);
  });

  it('une dias consecutivos con el mismo tipo y descripcion', () => {
    const ranges = groupCatalogRanges([mark(1, '2027-04-12'), mark(2, '2027-04-13'), mark(3, '2027-04-14')]);
    expect(ranges).toHaveLength(1);
    expect(ranges[0]).toMatchObject({ from: '2027-04-12', to: '2027-04-14' });
    expect(ranges[0]?.marks.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('separa por hueco de fechas, por tipo y por descripcion, aunque se intercalen', () => {
    const ranges = groupCatalogRanges([
      mark(1, '2027-04-12'),
      mark(2, '2027-04-12', { kind: 'blocked' }),
      mark(3, '2027-04-13'),
      mark(4, '2027-04-13', { label: 'Otro' }),
      mark(5, '2027-04-15'),
    ]);
    expect(ranges.map((r) => [r.from, r.to, r.marks.length])).toEqual([
      ['2027-04-12', '2027-04-13', 2],
      ['2027-04-12', '2027-04-12', 1],
      ['2027-04-13', '2027-04-13', 1],
      ['2027-04-15', '2027-04-15', 1],
    ]);
  });

  it('no une bloqueos por puesto de puestos distintos', () => {
    const ranges = groupCatalogRanges([
      mark(1, '2027-04-12', { kind: 'position_blocked', positionKeys: ['QUIMICO'] }),
      mark(2, '2027-04-13', { kind: 'position_blocked', positionKeys: ['CAJERO'] }),
    ]);
    expect(ranges).toHaveLength(2);
  });
});
