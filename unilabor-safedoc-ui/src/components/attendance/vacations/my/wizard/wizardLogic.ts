import { CalendarDays, CalendarRange, ClipboardCheck, PenLine, Send, type LucideIcon } from 'lucide-react';
import type { DraftEvaluation, GridDay, Semester } from '../../../../../types/vacations';
import { COLLECTIVE_DAY_MESSAGE, fmtDate, fullDayMessage, holidayMessage, isDgBlocked, requestedDayMessage } from '../../vacationFormat';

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
  { id: 'semester', label: 'Periodo', icon: CalendarRange, color: '#8b5cf6' },
  { id: 'days', label: 'Días', icon: CalendarDays, color: '#0ea5e9' },
  { id: 'review', label: 'Revisión', icon: ClipboardCheck, color: '#f59e0b' },
  { id: 'sign', label: 'Firma', icon: PenLine, color: '#ec4899' },
  { id: 'confirm', label: 'Enviar', icon: Send, color: '#10b981' },
];

/** Cupo del periodo frente a lo elegido. */
export interface QuotaUse {
  /** Días que aún puede pedir; null = sin tope en el calendario (fuerza mayor, que no agrega días, o cupo sin calcular: lo revisa el servidor). */
  free: number | null;
  /** Días que gasta la selección: agregados menos quitados, sin descansos. */
  used: number;
  /** Descansos y festivos: no gastan cupo. */
  rest: ReadonlySet<string>;
}

export const quotaUse = (
  kind: MyKind,
  allotment: { eligible: boolean; available_days: number } | null,
  addList: readonly string[],
  removeList: readonly string[],
  rest: ReadonlySet<string>,
): QuotaUse => {
  const spend = (dates: readonly string[]) => dates.filter((date) => !rest.has(date)).length;
  return {
    free: kind === 'force_majeure' || !allotment?.eligible ? null : Math.max(0, allotment.available_days),
    used: spend(addList) - spend(removeList),
    rest,
  };
};

const availableText = (days: number): string => `${days} ${days === 1 ? 'día disponible' : 'días disponibles'}`;

/** Por qué no cabe otro día en el cupo del periodo. */
export const quotaFullMessage = (free: number, kind: MyKind): string => {
  if (kind !== 'request') return 'No te quedan días libres: quita primero un día aprobado para moverlo.';
  if (free < 1) return 'Ya no tienes días disponibles en este periodo.';
  return `Ya elegiste ${free === 1 ? 'el único día disponible' : `los ${Math.floor(free)} días disponibles`} de este periodo. Quita uno para cambiarlo.`;
};

export interface WizardState {
  semesterId: number | null;
  /** RH tiene abierta hoy la ventana de solicitud del periodo. */
  requestOpen: boolean;
  privileged: boolean;
  /** Por qué hoy no se reciben solicitudes (ver `closedNotice`). */
  closedNotice: string;
  kind: MyKind;
  chosen: number;
  quota: QuotaUse;
  previewLoading: boolean;
  previewError: string;
  evaluation: DraftEvaluation | null;
  reason: string;
  signature: string | null;
}

/**
 * Periodo de la solicitud: lo decide RH, no el colaborador. Es el semestre con
 * la ventana abierta hoy o, si no, el que RH dejó abierto; sin ventana abierta,
 * el semestre en curso (solo para cambios o para quien tiene privilegio).
 */
export const requestPeriod = <T extends { semester: Semester }>(items: T[], today: string): { item: T; open: boolean } | null => {
  const sorted = [...items].sort((a, b) => a.semester.start_date.localeCompare(b.semester.start_date));
  const open = sorted.find((item) => item.semester.window_open_today) ?? sorted.find((item) => item.semester.window_status === 'open');
  if (open) return { item: open, open: open.semester.window_open_today };
  const current = sorted.find((item) => item.semester.start_date <= today && today <= item.semester.end_date);
  return current ? { item: current, open: false } : null;
};

/**
 * Por qué hoy no se reciben solicitudes en el periodo: aún sin abrir, la
 * subventana empieza otro día o la ventana ya cerró (con la fecha).
 */
export const closedNotice = (semester: Semester, today: string): string => {
  const draft = 'Recursos Humanos aún no abre el periodo para solicitar vacaciones.';
  if (semester.window_status === 'closed') return 'La ventana para solicitar vacaciones de este periodo ya cerró.';
  if (semester.window_status !== 'open') return draft;
  const { window_opens_on: opens, window_closes_on: closes, window2_opens_on: opens2, window2_closes_on: closes2 } = semester;
  if (opens && today < opens) return `La ventana para solicitar vacaciones abre el ${fmtDate(opens)}.`;
  if (opens2 && today < opens2) return `La 2.ª subventana para solicitar vacaciones abre el ${fmtDate(opens2)}.`;
  const last = closes2 ?? closes;
  if (last && today > last) return `La ventana para solicitar vacaciones cerró el ${fmtDate(last)}.`;
  return draft;
};

/** El motivo es obligatorio (mín. 5 caracteres) solo en el cambio por fuerza mayor. */
export const reasonRequired = (kind: MyKind): boolean => kind === 'force_majeure';
export const reasonIsValid = (kind: MyKind, reason: string): boolean => !reasonRequired(kind) || reason.trim().length >= 5;

/** Por qué no se puede salir de un paso hacia adelante; null si el paso está completo. */
export const stepIssue = (step: WizardStepId, state: WizardState): string | null => {
  switch (step) {
    case 'semester':
      if (!state.semesterId) return 'Recursos Humanos aún no habilita un periodo.';
      return state.kind === 'request' && !state.requestOpen && !state.privileged ? state.closedNotice : null;
    case 'days':
      if (state.chosen === 0) return 'Elige al menos un día.';
      return state.quota.free !== null && state.quota.used > Math.max(0, state.quota.free)
        ? `Tienes ${availableText(state.quota.free)} y elegiste ${state.quota.used}.`
        : null;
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

export type DayClickAction = { type: 'ignore' } | { type: 'error'; message: string } | { type: 'toggleAdd'; warning?: string } | { type: 'toggleRemove' };

export interface DailyLimitDays {
  max: number;
  action: 'block' | 'warn';
  /** Llenos según lo que cuenta la regla (Parámetros). */
  full: ReadonlySet<string>;
  /** Llenos solo contando solicitudes por resolver. */
  requested: ReadonlySet<string>;
}

/** Qué hace un toque en el calendario, con las mismas reglas que la solicitud anterior. */
export const dayClickAction = (
  date: string,
  day: GridDay,
  context: { kind: MyKind; privileged: boolean; approved: ReadonlySet<string>; collective: ReadonlySet<string>; pending: ReadonlySet<string>; dailyLimit: DailyLimitDays; selected: ReadonlySet<string>; quota: QuotaUse },
): DayClickAction => {
  if (context.collective.has(date)) return { type: 'error', message: COLLECTIVE_DAY_MESSAGE };
  if (context.pending.has(date)) return { type: 'ignore' };
  const approved = context.approved.has(date);
  if (day.holiday && !approved) return { type: 'error', message: holidayMessage(day.holiday) };
  if (isDgBlocked(day) && !approved && !context.privileged) {
    return { type: 'error', message: 'Día bloqueado por Dirección General: solo un colaborador con privilegio puede solicitarlo.' };
  }
  if (approved) {
    return context.kind === 'request'
      ? { type: 'error', message: 'Ese día ya es vacaciones aprobadas: para quitarlo elige un cambio.' }
      : { type: 'toggleRemove' };
  }
  // Quitar un día de la selección siempre se puede.
  if (context.selected.has(date)) return { type: 'toggleAdd' };
  const { free, used, rest } = context.quota;
  if (free !== null && !rest.has(date) && used + 1 > free) return { type: 'error', message: quotaFullMessage(free, context.kind) };
  const { max, action, full, requested } = context.dailyLimit;
  if (full.has(date)) {
    return action === 'block' && !context.privileged
      ? { type: 'error', message: `${fullDayMessage(max)} Elige otra fecha.` }
      : { type: 'toggleAdd', warning: `${fullDayMessage(max)} Puedes solicitarlo; RH decide.` };
  }
  if (requested.has(date)) return { type: 'toggleAdd', warning: `${requestedDayMessage(max)} Puedes solicitarlo; RH decide.` };
  return { type: 'toggleAdd' };
};

/** «lun 4 ene» para los chips de días. */
export const chipDate = (date: string): string =>
  new Date(`${date}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '').replace(/ de /g, ' ');
