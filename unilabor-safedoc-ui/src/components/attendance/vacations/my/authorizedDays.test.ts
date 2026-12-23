import { describe, expect, it } from 'vitest';
import type { VacationIncident } from '../../../../types/vacations';
import { authorizedPeriods } from './authorizedDays';

const item = (id: number, start: string, end: string, extra: Partial<VacationIncident> = {}): VacationIncident => ({
  id, start_date: start, end_date: end, days: 1, type: 'vacation', folio: null, kind: 'request', status: 'authorized', notes: null, ...extra,
});

describe('authorizedPeriods', () => {
  it('ordena en curso y por venir primero, y los disfrutados del más reciente al más antiguo', () => {
    const list = authorizedPeriods(
      [item(1, '2027-01-04', '2027-01-05'), item(2, '2027-02-01', '2027-02-02'), item(3, '2027-06-01', '2027-06-01'), item(4, '2027-03-09', '2027-03-11')],
      '2027-03-10',
    );
    expect(list.map((row) => [row.id, row.moment])).toEqual([[4, 'current'], [3, 'upcoming'], [2, 'past'], [1, 'past']]);
  });

  it('hoy cuenta como en curso y omite lo cancelado', () => {
    const list = authorizedPeriods([item(1, '2027-03-10', '2027-03-10'), item(2, '2027-03-12', '2027-03-12', { status: 'cancelled' })], '2027-03-10');
    expect(list.map((row) => [row.id, row.moment])).toEqual([[1, 'current']]);
  });

  it('distingue vacaciones, colectivos y descanso concedido, con el día de la semana', () => {
    const list = authorizedPeriods(
      [item(1, '2027-01-04', '2027-01-05'), item(2, '2027-03-22', '2027-03-22', { kind: 'collective' }), item(3, '2027-12-24', '2027-12-24', { kind: 'collective', type: 'company_rest' })],
      '2027-01-01',
    );
    expect(list.map((row) => row.type)).toEqual(['vacation', 'collective', 'rest']);
    expect(list[0]!.dates).toBe('lun 04/01/2027 al mar 05/01/2027');
    expect(list[1]!.dates).toBe('lun 22/03/2027');
  });
});
