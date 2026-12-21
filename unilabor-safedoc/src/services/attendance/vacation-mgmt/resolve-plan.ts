/**
 * Plan de una ronda de resolucion de RH (sin acceso a BD): que dias se deciden
 * ahora, cuales siguen pendientes y en que estado queda la solicitud.
 */

export interface DayDecision {
  date: string;
  operation: 'add' | 'remove';
  approve: boolean;
}

export interface ResolutionDay {
  day_date: string;
  operation: 'add' | 'remove';
  is_working_day: boolean;
  decision: 'pending' | 'approved' | 'rejected';
}

/** 'submitted' = aun quedan dias pendientes: la solicitud sigue abierta. */
export type ResolutionStatus = 'submitted' | 'approved' | 'partially_approved' | 'rejected';

export interface ResolutionPlan {
  /** Dias pendientes que se resuelven en esta ronda. */
  decided: Array<{ day: ResolutionDay; approve: boolean }>;
  approvedAdds: ResolutionDay[];
  approvedRemoves: ResolutionDay[];
  rejected: ResolutionDay[];
  /** Decisiones recibidas sobre dias que no son de la solicitud o ya estaban resueltos. */
  unknown: number;
  /** Dias que siguen pendientes despues de esta ronda. */
  remaining: number;
  /** Dias laborables pendientes antes de esta ronda (agregar - quitar, minimo 0). */
  pendingWorkingBefore: number;
  /** Dias laborables autorizados contando las rondas anteriores (agregar - quitar). */
  approvedWorkingTotal: number;
  status: ResolutionStatus;
}

const keyOf = (operation: string, date: string): string => `${operation}:${date}`;
const net = (days: ResolutionDay[]): number =>
  days.filter((day) => day.is_working_day).reduce((sum, day) => sum + (day.operation === 'add' ? 1 : -1), 0);

export const planResolution = (days: ResolutionDay[], decisions: DayDecision[]): ResolutionPlan => {
  const decisionOf = new Map(decisions.map((decision) => [keyOf(decision.operation, decision.date), decision.approve]));
  const pending = days.filter((day) => day.decision === 'pending');
  const decided = pending
    .filter((day) => decisionOf.has(keyOf(day.operation, day.day_date)))
    .map((day) => ({ day, approve: Boolean(decisionOf.get(keyOf(day.operation, day.day_date))) }));
  const approvedNow = decided.filter((item) => item.approve).map((item) => item.day);
  const rejected = decided.filter((item) => !item.approve).map((item) => item.day);
  const remaining = pending.length - decided.length;
  const approvedAll = [...days.filter((day) => day.decision === 'approved'), ...approvedNow];
  const status: ResolutionStatus =
    remaining > 0 ? 'submitted' : approvedAll.length === 0 ? 'rejected' : approvedAll.length === days.length ? 'approved' : 'partially_approved';
  return {
    decided,
    approvedAdds: approvedNow.filter((day) => day.operation === 'add'),
    approvedRemoves: approvedNow.filter((day) => day.operation === 'remove'),
    rejected,
    unknown: decisionOf.size - decided.length,
    remaining,
    pendingWorkingBefore: Math.max(0, net(pending)),
    approvedWorkingTotal: net(approvedAll),
    status,
  };
};
