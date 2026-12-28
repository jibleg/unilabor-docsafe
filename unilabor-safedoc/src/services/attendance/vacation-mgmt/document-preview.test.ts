import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../config/db', () => ({ default: { query: vi.fn() } }));

import { initialsByDay } from './pdf/calendar.pdf';
import { mergePreviewRows, type CalendarVacationRow, type RequestedRow } from './documents.service';

const person = (id: number, name: string, branch: string | null = 'CENTRO') => ({
  employee_id: id, full_name: name, employee_code: `E${id}`, position: null, branch_name: branch,
});
const authorized: CalendarVacationRow[] = [
  { ...person(1, 'Ana'), ranges: [{ start: '2027-02-01', end: '2027-02-02', days: 2 }], total_days: 2 },
];
const requested: RequestedRow[] = [
  { ...person(3, 'Carla', null), days: [{ date: '2027-03-05', working: true }] },
  { ...person(1, 'Ana'), days: [{ date: '2027-03-06', working: true }, { date: '2027-03-07', working: false }, { date: '2027-03-10', working: true }] },
];
const ids = (days: Parameters<typeof mergePreviewRows>[2]) => mergePreviewRows(authorized, requested, days).map((row) => row.employee_id);

describe('mergePreviewRows', () => {
  it('filtra a quien tiene días del tipo elegido', () => {
    expect(ids('authorized')).toEqual([1]);
    expect(ids('requested')).toEqual([1, 3]);
    expect(ids('both')).toEqual([1, 3]);
  });

  it('une en una fila lo autorizado y lo solicitado, y cuenta solo días hábiles', () => {
    expect(mergePreviewRows(authorized, requested, 'both')[0]).toMatchObject({
      total_days: 2,
      requested_days: 2,
      requested_ranges: [
        { start: '2027-03-06', end: '2027-03-07', days: 1 },
        { start: '2027-03-10', end: '2027-03-10', days: 1 },
      ],
    });
  });
});

describe('initialsByDay', () => {
  const rows = mergePreviewRows(authorized, requested, 'both');
  const text = (show: Parameters<typeof initialsByDay>[1], date: string) =>
    (initialsByDay(rows, show).get(date) ?? []).map((item) => `${item.code}${item.requested ? '?' : ''}`).join(' ');

  it('pone las iniciales en cada día del rango, según el filtro', () => {
    expect(['2027-02-01', '2027-02-02', '2027-02-03'].map((date) => text('both', date))).toEqual(['E1', 'E1', '']);
    expect([text('both', '2027-03-05'), text('both', '2027-03-06')]).toEqual(['E3?', 'E1?']);
    expect([text('authorized', '2027-03-06'), text('requested', '2027-02-01')]).toEqual(['', '']);
  });
});
