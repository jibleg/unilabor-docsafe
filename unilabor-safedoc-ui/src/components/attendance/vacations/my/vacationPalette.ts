import type { YearSummary } from '../../../../types/vacations';
import { moduleVisuals } from '../../../brand/moduleVisuals';

/** Colores de Mis vacaciones: el modulo (Asistencias) y el reparto de los dias, igual que la dona anual. */
export const ATTENDANCE_COLORS: [string, string] = [moduleVisuals.ATTENDANCE.from, moduleVisuals.ATTENDANCE.to];

/** Color base del asistente de solicitud (modulo RH, violeta). */
export const RH_COLORS: [string, string] = [moduleVisuals.RH.from, moduleVisuals.RH.to];

export const DAY_COLORS = {
  used: '#059669',
  collective: '#7c3aed',
  pending: '#f59e0b',
  available: '#1e73b4',
} as const;

/** Acento de cada semestre (1.º azul, 2.º violeta), como en el tablero de RH. */
export const HALF_COLORS: Record<1 | 2, [string, string]> = {
  1: ['#38bdf8', '#1e73b4'],
  2: ['#a78bfa', '#7c3aed'],
};

export interface DaySegment {
  key: keyof typeof DAY_COLORS;
  label: string;
  value: number;
}

/** Barra apilada de dias (usados, colectivos, en analisis, libres), animada al aparecer. */
export const segmentWidths = (segments: DaySegment[]): Array<DaySegment & { percent: number }> => {
  const base = Math.max(segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0), 1);
  return segments.map((segment) => ({ ...segment, percent: (Math.max(0, segment.value) / base) * 100 }));
};

/** Años a elegir: solo el vigente, el anterior y el siguiente (si no hay ninguno, todos). */
export const nearbyYears = (years: YearSummary[], currentYear: number): YearSummary[] => {
  const nearby = years.filter((item) => Math.abs(item.year - currentYear) <= 1);
  return nearby.length > 0 ? nearby : years;
};
