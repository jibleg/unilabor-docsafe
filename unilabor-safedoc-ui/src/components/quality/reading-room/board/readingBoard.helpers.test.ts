import { describe, expect, it } from 'vitest';
import type { BoardCollaborator, ReadingStatusCounts } from '../../../../types/models';
import { compareByAttention, emptyCounts, relativeDeadline, signedRate, situationOf, summarizeByArea } from './readingBoard.helpers';

const counts = (partial: Partial<ReadingStatusCounts>): ReadingStatusCounts => {
  const base = { ...emptyCounts(), ...partial };
  return { ...base, total: partial.total ?? base.signed + base.read + base.in_progress + base.pending + base.expired };
};

const person = (name: string, area: string | null, partial: Partial<ReadingStatusCounts>): BoardCollaborator => ({
  user_id: name,
  full_name: name,
  email: `${name}@x`,
  area,
  position: null,
  counts: counts(partial),
  next_deadline_at: null,
  last_signed_at: null,
});

describe('readingBoard.helpers', () => {
  it('situationOf va de lo más urgente a lo resuelto', () => {
    expect(situationOf(counts({}))).toBe('none');
    expect(situationOf(counts({ signed: 2, expired: 1, due_soon: 1 }))).toBe('expired');
    expect(situationOf(counts({ in_progress: 1, due_soon: 1 }))).toBe('due_soon');
    expect(situationOf(counts({ signed: 1, read: 1 }))).toBe('open');
    expect(situationOf(counts({ signed: 3 }))).toBe('complete');
  });

  it('signedRate redondea y no divide entre cero', () => {
    expect(signedRate(counts({}))).toBe(0);
    expect(signedRate(counts({ signed: 1, pending: 2 }))).toBe(33);
  });

  it('summarizeByArea suma por área, omite a quien no tiene lecturas y pone primero las vencidas', () => {
    const areas = summarizeByArea([
      person('a', 'Química', { signed: 2 }),
      person('b', 'Química', { expired: 1, signed: 1 }),
      person('c', null, { signed: 1, pending: 1 }),
      person('d', 'Toma', {}),
    ]);
    expect(areas.map((area) => area.area)).toEqual(['Química', 'Sin área']);
    expect(areas[0]).toMatchObject({ people: 2, counts: { total: 4, signed: 3, expired: 1 } });
  });

  it('compareByAttention ordena vencidas, por vencer, en curso, sin lecturas y al día', () => {
    const list = [
      person('al dia', null, { signed: 1 }),
      person('sin', null, {}),
      person('curso', null, { pending: 1 }),
      person('pronto', null, { pending: 1, due_soon: 1 }),
      person('vencida', null, { expired: 1 }),
    ].sort(compareByAttention);
    expect(list.map((item) => item.full_name)).toEqual(['vencida', 'pronto', 'curso', 'sin', 'al dia']);
  });

  it('relativeDeadline expresa el plazo en horas o días', () => {
    const now = Date.parse('2026-12-02T12:00:00Z');
    expect(relativeDeadline('2026-12-02T15:00:00Z', now)).toBe('en 3 h');
    expect(relativeDeadline('2026-11-28T12:00:00Z', now)).toBe('hace 4 d');
    expect(relativeDeadline(null, now)).toBe('—');
  });
});
