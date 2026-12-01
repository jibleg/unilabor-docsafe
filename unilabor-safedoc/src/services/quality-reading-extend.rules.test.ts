import { describe, expect, it } from 'vitest';
import { evaluateCandidate, planExtension, type ExtendCandidate } from './quality-reading-extend.rules';

const NOW = new Date('2026-12-01T18:00:00Z');
const NEW_DEADLINE = new Date('2026-12-03T18:00:00Z');

const candidate = (overrides: Partial<ExtendCandidate>): ExtendCandidate => ({
  reading_id: 1,
  user_id: 'u1',
  user_name: 'Ana',
  status: 'expired',
  deadline_at: new Date(NOW.getTime() - 3_600_000),
  induction_linked: false,
  has_other_active: false,
  other_active_deadline_at: null,
  ...overrides,
});

describe('evaluateCandidate', () => {
  it('admite una vencida sin otra activa', () => {
    expect(evaluateCandidate(candidate({}), NEW_DEADLINE)).toBeNull();
  });

  it('rechaza firmadas, canceladas, de Induccion y las que tienen otra activa', () => {
    expect(evaluateCandidate(candidate({ status: 'signed' }), NEW_DEADLINE)).toBe('SIGNED');
    expect(evaluateCandidate(candidate({ status: 'cancelled' }), NEW_DEADLINE)).toBe('CANCELLED');
    expect(evaluateCandidate(candidate({ induction_linked: true }), NEW_DEADLINE)).toBe('INDUCTION_LINKED');
    expect(evaluateCandidate(candidate({ has_other_active: true }), NEW_DEADLINE)).toBe('HAS_ACTIVE');
  });

  it('rechaza si el limite actual ya es igual o posterior al nuevo', () => {
    expect(evaluateCandidate(candidate({ status: 'pending', deadline_at: NEW_DEADLINE }), NEW_DEADLINE)).toBe('NOT_LATER');
    expect(evaluateCandidate(candidate({ status: 'pending', deadline_at: null }), NEW_DEADLINE)).toBeNull();
  });
});

describe('planExtension', () => {
  it('omite la vencida cuando el usuario ya tiene otra activa y amplia la activa', () => {
    const plan = planExtension(
      [
        candidate({ reading_id: 10, status: 'expired', has_other_active: true, other_active_deadline_at: NOW }),
        candidate({ reading_id: 20, status: 'in_progress', deadline_at: NOW }),
      ],
      NEW_DEADLINE,
    );
    expect(plan.eligible.map((item) => item.reading_id)).toEqual([20]);
    expect(plan.skipped).toHaveLength(1);
    expect(plan.skipped[0]).toMatchObject({ reading_id: 10, reason_code: 'HAS_ACTIVE' });
    expect(plan.skipped[0]!.reason).toContain('amplía esa');
  });

  it('con dos vencidas del mismo usuario solo reactiva la mas reciente', () => {
    const plan = planExtension(
      [candidate({ reading_id: 5 }), candidate({ reading_id: 9 }), candidate({ reading_id: 7, user_id: 'u2' })],
      NEW_DEADLINE,
    );
    expect(plan.eligible.map((item) => item.reading_id).sort()).toEqual([7, 9]);
    expect(plan.skipped).toEqual([expect.objectContaining({ reading_id: 5, reason_code: 'DUPLICATE_USER' })]);
  });

  it('marca como no encontradas las lecturas pedidas que no son de la publicacion', () => {
    const plan = planExtension([candidate({ reading_id: 1 })], NEW_DEADLINE, [1, 99]);
    expect(plan.eligible.map((item) => item.reading_id)).toEqual([1]);
    expect(plan.skipped).toEqual([expect.objectContaining({ reading_id: 99, reason_code: 'NOT_FOUND', user_name: '' })]);
  });

  it('las omisiones no impiden ampliar al resto del lote', () => {
    const plan = planExtension(
      [
        candidate({ reading_id: 1, status: 'signed' }),
        candidate({ reading_id: 2, user_id: 'u2', induction_linked: true }),
        candidate({ reading_id: 3, user_id: 'u3', status: 'pending', deadline_at: NOW }),
      ],
      NEW_DEADLINE,
    );
    expect(plan.eligible.map((item) => item.reading_id)).toEqual([3]);
    expect(plan.skipped.map((item) => item.reason_code)).toEqual(['SIGNED', 'INDUCTION_LINKED']);
  });
});
