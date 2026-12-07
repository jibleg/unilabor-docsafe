import { CalendarDays, CalendarRange, ClipboardCheck, PenLine, Send, type LucideIcon } from 'lucide-react';
import type { DraftEvaluation, GridDay } from '../../../../../types/vacations';
import { isDgBlocked } from '../../vacationFormat';

export type MyKind = 'request' | 'privileged_change' | 'force_majeure';

export type WizardStepId = 'semester' | 'days' | 'review' | 'sign' | 'confirm';

export interface WizardStep {
  id: WizardStepId;
  label: string;
  icon: LucideIcon;
  /** Color plano del paso (estilo flat del wizard). */
  color: string;
}

/** Pasos de la solicitud, en orden. */
export const WIZARD_STEPS: WizardStep[] = [
  { id: 'semester', label: 'Semestre', icon: CalendarRange, color: '#8b5cf6' },
  { id: 'days', label: 'Días', icon: CalendarDays, color: '#0ea5e9' },
  { id: 'review', label: 'Revisión', icon: ClipboardCheck, color: '#f59e0b' },
  { id: 'sign', label: 'Firma', icon: PenLine, color: '#ec4899' },
  { id: 'confirm', label: 'Enviar', icon: Send, color: '#10b981' },
];

export interface WizardState {
  semesterId: number | null;
  kind: MyKind;
  chosen: number;
  previewLoading: boolean;
  previewError: string;
  evaluation: DraftEvaluation | null;
  reason: string;
  signature: string | null;
}

/** El motivo es obligatorio (mín. 5 caracteres) solo en el cambio por fuerza mayor. */
export const reasonRequired = (kind: MyKind): boolean => kind === 'force_majeure';
export const reasonIsValid = (kind: MyKind, reason: string): boolean => !reasonRequired(kind) || reason.trim().length >= 5;

/** Por qué no se puede salir de un paso hacia adelante; null si el paso está completo. */
export const stepIssue = (step: WizardStepId, state: WizardState): string | null => {
  switch (step) {
    case 'semester':
      return state.semesterId ? null : 'Elige un semestre.';
    case 'days':
      return state.chosen > 0 ? null : 'Elige al menos un día.';
    case 'review':
      if (state.previewLoading) return 'Revisando fechas…';
      if (state.previewError) return state.previewError;
      if (!state.evaluation) return 'Revisando fechas…';
      return state.evaluation.errors.length ? 'Corrige las fechas marcadas en rojo.' : null;
    case 'sign':
      if (!reasonIsValid(state.kind, state.reason)) return 'Escribe el motivo.';
      return state.signature ? null : 'Falta tu firma.';
    case 'confirm':
      return null;
  }
};

/** Primer paso con pendiente antes de `target`; `target` si todos los anteriores están completos. */
export const furthestReachable = (target: number, state: WizardState): number => {
  for (let index = 0; index < target; index += 1) {
    if (stepIssue(WIZARD_STEPS[index]!.id, state)) return index;
  }
  return target;
};

export type DayClickAction = { type: 'ignore' } | { type: 'error'; message: string } | { type: 'toggleAdd' } | { type: 'toggleRemove' };

/** Qué hace un toque en el calendario, con las mismas reglas que la solicitud anterior. */
export const dayClickAction = (
  date: string,
  day: GridDay,
  context: { kind: MyKind; privileged: boolean; approved: ReadonlySet<string>; collective: ReadonlySet<string>; pending: ReadonlySet<string> },
): DayClickAction => {
  if (context.collective.has(date) || context.pending.has(date)) return { type: 'ignore' };
  const approved = context.approved.has(date);
  if (isDgBlocked(day) && !approved && !context.privileged) {
    return { type: 'error', message: 'Día bloqueado por Dirección General: solo un colaborador con privilegio puede solicitarlo.' };
  }
  if (approved) {
    return context.kind === 'request'
      ? { type: 'error', message: 'Ese día ya es vacaciones aprobadas: para quitarlo elige un cambio.' }
      : { type: 'toggleRemove' };
  }
  return { type: 'toggleAdd' };
};

/** «lun 4 ene» para los chips de días. */
export const chipDate = (date: string): string =>
  new Date(`${date}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '').replace(/ de /g, ' ');
