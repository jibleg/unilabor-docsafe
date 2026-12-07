import { describe, expect, it } from 'vitest';
import type { DayCardDay, DayCardSemester } from '../../../../types/vacations';
import { capacityOf, cellsFor } from './dayCardLayout';

const day = (date: string, status: DayCardDay['status']): DayCardDay => ({ date, status, amount: 1, folio: null, request_id: null });
const semester = (over: Partial<DayCardSemester> = {}): DayCardSemester => ({
  half: 1, label: 'Ene–Jun', projected: false, eligible: true, annual_entitlement: 20, quota_days: 10, collective_days: 0, carried_in_days: 0,
  adjustment_days: 0, transfer_days: 0, used_days: 0, pending_days: 0, available_days: 10, days: [], ...over,
});

describe('tarjeta de días', () => {
  it('el cupo suma arrastre y ajuste; sin derecho es 0', () => {
    expect(capacityOf(semester({ quota_days: 11, carried_in_days: 3, adjustment_days: 0.5 }))).toBe(15);
    expect(capacityOf(semester({ eligible: false }))).toBe(0);
  });

  it('los colectivos van aparte del cupo pero ocupan casilla', () => {
    expect(capacityOf(semester({ quota_days: 11, collective_days: 2 }))).toBe(13);
  });

  it('ordena ocupados, luego en análisis, disponibles y fuera del cupo', () => {
    const cells = cellsFor(semester({ quota_days: 4, days: [day('2027-03-02', 'pending'), day('2027-02-01', 'used'), day('2027-05-10', 'scheduled')] }), 6);
    expect(cells.map((cell) => (cell.kind === 'day' ? cell.day.status : cell.kind))).toEqual(['used', 'scheduled', 'pending', 'available', 'outside', 'outside']);
  });

  it('los colectivos por aplicar no salen como disponibles', () => {
    const cells = cellsFor(semester({ quota_days: 11, collective_days: 2, available_days: 11 }), 14);
    const kinds = cells.map((cell) => cell.kind);
    expect(kinds.filter((kind) => kind === 'collective')).toHaveLength(2);
    expect(kinds.filter((kind) => kind === 'available')).toHaveLength(11);
    expect(kinds.at(-1)).toBe('outside');
  });

  it('ya aplicados, los colectivos son días ocupados y no se reservan', () => {
    const cells = cellsFor(semester({ quota_days: 11, collective_days: 2, available_days: 11, days: [day('2027-03-25', 'used'), day('2027-03-26', 'used')] }), 13);
    expect(cells.filter((cell) => cell.kind === 'collective')).toHaveLength(0);
    expect(cells.filter((cell) => cell.kind === 'available')).toHaveLength(11);
  });

  it('marca como excedente lo que pasa del cupo', () => {
    const cells = cellsFor(semester({ quota_days: 1, days: [day('2027-01-04', 'used'), day('2027-01-05', 'used')] }), 2);
    expect(cells.map((cell) => cell.kind === 'day' && cell.excess)).toEqual([false, true]);
  });
});
