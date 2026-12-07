import type { IssueLevel } from '../../../../types/vacationImport';
import { moduleGradient, moduleVisuals } from '../../../brand/moduleVisuals';

/** Paleta y clases compartidas del asistente de importacion (color del modulo Asistencias). */

export const ATTENDANCE = moduleVisuals.ATTENDANCE;
export const attendanceGradient = moduleGradient(ATTENDANCE);

export const gradientButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50';

export const LEVEL_STYLE: Record<IssueLevel, { label: string; chip: string; cell: string; dot: string }> = {
  error: { label: 'Error', chip: 'bg-rose-100 text-rose-700', cell: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-300', dot: 'bg-rose-500' },
  review: { label: 'Revisar', chip: 'bg-amber-100 text-amber-800', cell: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-300', dot: 'bg-amber-500' },
  warning: { label: 'Aviso', chip: 'bg-orange-100 text-orange-700', cell: 'bg-orange-50 text-orange-700', dot: 'bg-orange-400' },
  info: { label: 'Nota', chip: 'bg-sky-100 text-sky-700', cell: 'bg-sky-50 text-sky-700', dot: 'bg-sky-400' },
};

/** El nivel mas grave de una lista de observaciones. */
export const worstLevel = (levels: IssueLevel[]): IssueLevel | null =>
  (['error', 'review', 'warning', 'info'] as const).find((level) => levels.includes(level)) ?? null;

export const fmtDays = (value: number | null): string => (value === null ? '—' : Number.isInteger(value) ? String(value) : value.toFixed(1));
