import { describe, expect, it } from 'vitest';
import { planResolution, type ResolutionDay } from './resolve-plan';

const day = (date: string, over: Partial<ResolutionDay> = {}): ResolutionDay => ({
  day_date: date, operation: 'add', is_working_day: true, decision: 'pending', ...over,
});
const decide = (date: string, approve: boolean) => ({ date, operation: 'add' as const, approve });

describe('planResolution', () => {
  const days = [day('2027-01-12'), day('2027-01-13'), day('2027-01-14')];

  it('los dias no indicados siguen pendientes y la solicitud sigue abierta', () => {
    const plan = planResolution(days, [decide('2027-01-12', true)]);
    expect(plan.status).toBe('submitted');
    expect(plan.remaining).toBe(2);
    expect(plan.approvedAdds.map((item) => item.day_date)).toEqual(['2027-01-12']);
    expect(plan.rejected).toEqual([]);
    expect(plan.approvedWorkingTotal).toBe(1);
    expect(plan.pendingWorkingBefore).toBe(3);
  });

  it('una ronda posterior completa la solicitud contando lo ya resuelto', () => {
    const later = [day('2027-01-12', { decision: 'approved' }), day('2027-01-13'), day('2027-01-14')];
    expect(planResolution(later, [decide('2027-01-13', true), decide('2027-01-14', true)])).toMatchObject({ status: 'approved', remaining: 0, approvedWorkingTotal: 3 });
    expect(planResolution(later, [decide('2027-01-13', false), decide('2027-01-14', false)])).toMatchObject({ status: 'partially_approved', approvedWorkingTotal: 1 });
    expect(planResolution(later, [decide('2027-01-13', false)])).toMatchObject({ status: 'submitted', remaining: 1 });
  });

  it('cierra como rechazada cuando no se autorizo ningun dia', () => {
    const later = [day('2027-01-12', { decision: 'rejected' }), day('2027-01-13')];
    expect(planResolution(later, [decide('2027-01-13', false)]).status).toBe('rejected');
  });

  it('en una sola ronda con todos los dias se comporta como antes', () => {
    expect(planResolution(days, days.map((item) => decide(item.day_date, true))).status).toBe('approved');
    expect(planResolution(days, days.map((item) => decide(item.day_date, false))).status).toBe('rejected');
    expect(planResolution(days, [decide('2027-01-12', true), decide('2027-01-13', false), decide('2027-01-14', false)]).status).toBe('partially_approved');
  });

  it('marca las decisiones sobre dias ya resueltos o ajenos a la solicitud', () => {
    const later = [day('2027-01-12', { decision: 'approved' }), day('2027-01-13')];
    expect(planResolution(later, [decide('2027-01-12', false), decide('2027-01-13', true)]).unknown).toBe(1);
    expect(planResolution(later, [decide('2027-02-01', true)]).unknown).toBe(1);
  });

  it('los dias no laborables no cuentan en los dias autorizados', () => {
    const mixed = [day('2027-01-16', { is_working_day: false }), day('2027-01-18'), day('2027-01-11', { operation: 'remove' })];
    const plan = planResolution(mixed, [decide('2027-01-16', true), decide('2027-01-18', true), { date: '2027-01-11', operation: 'remove', approve: true }]);
    expect(plan.approvedWorkingTotal).toBe(0);
    expect(plan.approvedRemoves).toHaveLength(1);
  });
});
