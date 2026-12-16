import { describe, expect, it } from 'vitest';
import { clarificationDeadline, daysUntilDeadline, type DeadlineRule } from './clarifications';

const rule = (over: Partial<DeadlineRule> = {}): DeadlineRule => ({ clarification_days: 15, clarification_day_type: 'business', default_workdays: 'mon_sat', ...over });

describe('plazo de aclaracion', () => {
  it('cuenta dias habiles de lunes a sabado, sin domingos ni festivos', () => {
    // Lunes 4 de enero de 2027: 15 habiles despues es jueves 21.
    expect(clarificationDeadline('2027-01-04', rule(), new Set())).toBe('2027-01-21');
    expect(clarificationDeadline('2027-01-04', rule(), new Set(['2027-01-12']))).toBe('2027-01-22');
    expect(clarificationDeadline('2027-01-04', rule({ default_workdays: 'mon_fri' }), new Set())).toBe('2027-01-25');
  });
  it('naturales: suma directa', () => {
    expect(clarificationDeadline('2027-01-04', rule({ clarification_day_type: 'calendar' }), new Set(['2027-01-12']))).toBe('2027-01-19');
  });
  it('dias restantes: 0 el ultimo dia y null vencido', () => {
    expect(daysUntilDeadline('2027-01-05', '2027-01-21', rule(), new Set())).toBe(14);
    expect(daysUntilDeadline('2027-01-21', '2027-01-21', rule(), new Set())).toBe(0);
    expect(daysUntilDeadline('2027-01-22', '2027-01-21', rule(), new Set())).toBeNull();
  });
});
