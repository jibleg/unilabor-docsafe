import { describe, expect, it } from 'vitest';
import type { MyReading } from '../../../types/models';
import { compareReadings, deadlineInfo, greeting, groupOf, needsAttention, summarize } from './myReadings.helpers';

const NOW = Date.parse('2026-12-02T18:00:00Z');
const hoursFromNow = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();

const reading = (id: number, partial: Partial<MyReading>): MyReading => ({
  id,
  publication_id: 1,
  document_id: 'doc',
  document_title: `Doc ${id}`,
  instructions: null,
  status: 'pending',
  deadline_at: hoursFromNow(100),
  started_at: null,
  read_completed_at: null,
  signed_at: null,
  pages_total: 10,
  pages_seen: [],
  pages_seen_count: 0,
  min_seconds_per_page: 1,
  active_seconds: 0,
  current_page: null,
  has_signed_copy: false,
  ...partial,
});

describe('myReadings.helpers', () => {
  it('agrupa por lo que le toca al lector', () => {
    expect(groupOf(reading(1, { status: 'pending' }))).toBe('todo');
    expect(groupOf(reading(1, { status: 'in_progress' }))).toBe('todo');
    expect(groupOf(reading(1, { status: 'read' }))).toBe('sign');
    expect(groupOf(reading(1, { status: 'expired' }))).toBe('expired');
    expect(groupOf(reading(1, { status: 'signed' }))).toBe('signed');
    expect(groupOf(reading(1, { status: 'cancelled' }))).toBeNull();
  });

  it('describe el plazo con su tono', () => {
    expect(deadlineInfo(reading(1, { deadline_at: hoursFromNow(5) }), NOW)).toEqual({ tone: 'urgent', label: 'Vence en 5 h' });
    expect(deadlineInfo(reading(1, { deadline_at: hoursFromNow(60) }), NOW).tone).toBe('soon');
    expect(deadlineInfo(reading(1, { deadline_at: hoursFromNow(240) }), NOW)).toEqual({ tone: 'calm', label: 'Vence en 10 d' });
    expect(deadlineInfo(reading(1, { status: 'expired', deadline_at: hoursFromNow(-30) }), NOW)).toEqual({ tone: 'overdue', label: 'Venció hace 30 h' });
    expect(deadlineInfo(reading(1, { deadline_at: null }), NOW).label).toBe('Sin plazo');
  });

  it('marca atención en vencidas, por firmar y por vencer en 24 h', () => {
    expect(needsAttention(reading(1, { status: 'expired' }), NOW)).toBe(true);
    expect(needsAttention(reading(1, { status: 'read' }), NOW)).toBe(true);
    expect(needsAttention(reading(1, { deadline_at: hoursFromNow(10) }), NOW)).toBe(true);
    expect(needsAttention(reading(1, { deadline_at: hoursFromNow(100) }), NOW)).toBe(false);
    expect(needsAttention(reading(1, { status: 'signed' }), NOW)).toBe(false);
  });

  it('ordena vencidas, por firmar, por leer (plazo más próximo) y firmadas al final', () => {
    const list = [
      reading(1, { status: 'signed', signed_at: hoursFromNow(-5) }),
      reading(2, { deadline_at: hoursFromNow(80) }),
      reading(3, { status: 'read' }),
      reading(4, { deadline_at: hoursFromNow(8) }),
      reading(5, { status: 'expired' }),
    ].sort(compareReadings);
    expect(list.map((item) => item.id)).toEqual([5, 3, 4, 2, 1]);
  });

  it('resume y calcula el % firmado sin contar canceladas', () => {
    const summary = summarize([
      reading(1, { status: 'signed' }),
      reading(2, { status: 'in_progress' }),
      reading(3, { status: 'read' }),
      reading(4, { status: 'cancelled' }),
    ]);
    expect(summary).toMatchObject({ total: 3, todo: 1, inProgress: 1, sign: 1, signed: 1, rate: 33 });
  });

  it('saluda según la hora local', () => {
    expect(greeting(new Date(2026, 11, 2, 9).getTime())).toBe('Buenos días');
    expect(greeting(new Date(2026, 11, 2, 15).getTime())).toBe('Buenas tardes');
    expect(greeting(new Date(2026, 11, 2, 21).getTime())).toBe('Buenas noches');
  });
});

describe('agendaBucketOf', () => {
  it('reparte por plazo', async () => {
    const { agendaBucketOf } = await import('./myReadings.helpers');
    expect(agendaBucketOf(reading(1, { status: 'expired' }), NOW)).toBe('overdue');
    expect(agendaBucketOf(reading(1, { deadline_at: hoursFromNow(20) }), NOW)).toBe('day');
    expect(agendaBucketOf(reading(1, { deadline_at: hoursFromNow(100) }), NOW)).toBe('week');
    expect(agendaBucketOf(reading(1, { deadline_at: hoursFromNow(400) }), NOW)).toBe('later');
    expect(agendaBucketOf(reading(1, { deadline_at: null }), NOW)).toBe('none');
  });
});
