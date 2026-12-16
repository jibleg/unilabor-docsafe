import type { Clarification, ClarificationInput, ClarificationKind, ClarificationStatus, DayPunch, DayResult } from '../../../api/service.api-my-attendance';

export const KIND_LABEL: Record<ClarificationKind, string> = {
  missing_in: 'No quedó mi entrada',
  missing_out: 'No quedó mi salida',
  wrong_time: 'La hora no es correcta',
  absence: 'Falta justificada',
  other: 'Otro',
};

export const CLARIFICATION_STATUS: Record<ClarificationStatus, { label: string; className: string }> = {
  pending: { label: 'En revisión', className: 'bg-amber-100 text-amber-800' },
  accepted: { label: 'Aceptada', className: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Rechazada', className: 'bg-red-100 text-red-800' },
};

/** Qué campos de hora pide cada motivo. */
export const asksFor = (kind: ClarificationKind): { in: boolean; out: boolean } => ({
  in: kind === 'missing_in' || kind === 'wrong_time',
  out: kind === 'missing_out' || kind === 'wrong_time',
});

/** Motivo más probable según lo que falta en el día. */
export const suggestKind = (result: Pick<DayResult, 'clock_in_at' | 'clock_out_at' | 'reason'> | null, punches: readonly DayPunch[]): ClarificationKind => {
  if (punches.length === 0) return 'absence';
  if (result?.reason === 'missing_exit' || (result?.clock_in_at && !result.clock_out_at)) return 'missing_out';
  if (result && !result.clock_in_at) return 'missing_in';
  return 'wrong_time';
};

export const validateClarification = (form: Pick<ClarificationInput, 'kind' | 'requested_in' | 'requested_out' | 'comment'>): string | null => {
  if (form.kind === 'missing_in' && !form.requested_in) return 'Indica la hora de entrada.';
  if (form.kind === 'missing_out' && !form.requested_out) return 'Indica la hora de salida.';
  if (form.kind === 'wrong_time' && !form.requested_in && !form.requested_out) return 'Indica la hora correcta.';
  if (form.comment.trim().length < 5) return 'Explica qué ocurrió (mínimo 5 caracteres).';
  return null;
};

export const requestedTimes = (item: Pick<Clarification, 'requested_in' | 'requested_out'>): string =>
  [item.requested_in ? `Entrada ${item.requested_in}` : null, item.requested_out ? `Salida ${item.requested_out}` : null].filter(Boolean).join(' · ');

export const daysLeftText = (daysLeft: number, dayType: 'business' | 'calendar'): string => {
  if (daysLeft === 0) return 'vence hoy';
  const unit = dayType === 'business' ? (daysLeft === 1 ? 'día hábil' : 'días hábiles') : daysLeft === 1 ? 'día' : 'días';
  return `${daysLeft === 1 ? 'queda' : 'quedan'} ${daysLeft} ${unit}`;
};

/** Semanas (lunes a domingo) del mes 'AAAA-MM'; null en los huecos. */
export const monthWeeks = (month: string): Array<Array<string | null>> => {
  const [year, index] = month.split('-').map(Number) as [number, number];
  const total = new Date(year, index, 0).getDate();
  const lead = (new Date(year, index - 1, 1).getDay() + 6) % 7;
  const cells: Array<string | null> = [...Array<null>(lead).fill(null), ...Array.from({ length: total }, (_, day) => `${month}-${String(day + 1).padStart(2, '0')}`)];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
};

export const shiftMonth = (month: string, delta: number): string => {
  const [year, index] = month.split('-').map(Number) as [number, number];
  const date = new Date(year, index - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};
