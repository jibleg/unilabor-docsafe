import type { BoardItem, Light, PeriodItem } from '../../../api/service.api-quality-indicators';
import { LIGHTS, isOverdue, isPending, periodLabel, targetText, valueText } from './indicatorFormat';

/** Lectura del tablero de indicadores (funciones puras). */

export type BoardGroup = Light | 'NONE';

/** Cómo va el año: el semáforo del acumulado, o sin datos. */
export const groupOf = (item: BoardItem): BoardGroup => item.accumulated?.light ?? 'NONE';

export const countGroups = (items: BoardItem[]): Record<BoardGroup, number> => {
  const counts: Record<BoardGroup, number> = { GREEN: 0, YELLOW: 0, RED: 0, NONE: 0 };
  for (const item of items) counts[groupOf(item)] += 1;
  return counts;
};

/**
 * Color de cada celda. Las que no cumplen van en color pleno y las que cumplen en
 * un tono claro: se distinguen también sin ver el color.
 */
export const CELL: Record<Light, string> = {
  GREEN: 'bg-emerald-100 text-emerald-900',
  YELLOW: 'bg-amber-300 text-amber-950',
  RED: 'bg-rose-600 text-white',
};

export const isMissing = (period: PeriodItem) => isPending(period) || isOverdue(period);

export const cellClass = (period: PeriodItem): string => {
  if (period.result) return period.light ? CELL[period.light] : 'bg-slate-100 text-slate-700';
  if (isMissing(period)) return 'border border-dashed border-slate-400 text-slate-500';
  return 'bg-slate-50 text-slate-400';
};

/** Todo lo que dice una celda, para el título y los lectores de pantalla. */
export const cellText = (item: BoardItem, period: PeriodItem): string => {
  const name = periodLabel(item.frequency, period.period);
  if (period.result) {
    const light = period.light ? LIGHTS[period.light].label : 'Sin evaluar';
    return `${name}: ${valueText(item.kind, item.unit, period.result.value)}, meta ${targetText(item, period.target)}. ${light}${period.in_progress ? ' (avance)' : ''}`;
  }
  if (isMissing(period)) return `${name}: sin captura`;
  if (period.in_progress) return `${name}: en curso`;
  return period.state === 'BEFORE_START' ? `${name}: no se medía` : `${name}: por venir`;
};

/** Meses que abarca cada periodo: ocupa esas columnas del tablero. */
export const spanOf = (item: BoardItem): number => 12 / item.periods.length;

/** Valor sin unidad, para una celda angosta. */
export const shortValue = (item: BoardItem, value: number | null): string =>
  value === null ? 'S/C' : value.toLocaleString('es-MX', { minimumFractionDigits: item.kind === 'COUNT' ? 0 : 1, maximumFractionDigits: 1 });

/** Un indicador con lo que tiene cada unidad. */
export interface ComparisonRow {
  /** Ficha del indicador; es la misma en todas las unidades. */
  indicator: BoardItem;
  /** Por id de unidad; las que no lo miden no están. */
  units: Map<number, BoardItem>;
}

export const comparisonRows = (items: BoardItem[]): ComparisonRow[] => {
  const rows = new Map<number, ComparisonRow>();
  for (const item of items) {
    const row = rows.get(item.id) ?? { indicator: item, units: new Map<number, BoardItem>() };
    row.units.set(item.branch_id, item);
    rows.set(item.id, row);
  }
  return [...rows.values()];
};

/** Periodos capturados de los que ya tocaban: dos acumulados solo se comparan bien si cubren lo mismo. */
export const coverage = (item: BoardItem): { captured: number; due: number } => ({
  captured: item.periods.filter((period) => period.result).length,
  due: item.periods.filter((period) => period.result || isMissing(period)).length,
});

/** Color fijo de cada unidad en las gráficas, por su lugar en la lista; orden validado para daltonismo. */
const UNIT_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const unitColor = (index: number): string => UNIT_COLORS[index] ?? '#64748b';

/** Color de cada resultado en las gráficas. */
const FILL: Record<Light, string> = { GREEN: '#059669', YELLOW: '#f59e0b', RED: '#e11d48' };
export const fillOf = (light: Light | null): string => (light ? FILL[light] : '#94a3b8');

/** Ancho por periodo desde el que cabe el valor de todos los meses. */
export const LABEL_SLOT = 44;

/** El borde blanco mantiene legible el número cuando cruza la línea de la meta. */
export const HALO = { paintOrder: 'stroke', stroke: '#fff', strokeWidth: 4, strokeLinejoin: 'round' } as const;

/** Cuánto mejor (+) o peor (−) que la meta de ese periodo, sea la meta un mínimo o un máximo. */
export const goalGap = (item: BoardItem, period: PeriodItem): number | null => {
  const value = period.result?.value ?? null;
  if (value === null || period.target === null) return null;
  const gap = item.direction === 'HIGHER' ? value - period.target : period.target - value;
  // Un decimal, como se muestra y se evalúa; «+ 0» evita el −0.
  return Math.round(gap * 10) / 10 + 0;
};

/** «4.4 puntos mejor que la meta». */
export const gapText = (item: BoardItem, gap: number): string => {
  if (gap === 0) return 'Justo en la meta';
  const unit = item.kind === 'PERCENT' ? 'puntos' : item.unit;
  return `${[Math.abs(gap).toLocaleString('es-MX'), unit].filter(Boolean).join(' ')} ${gap > 0 ? 'mejor' : 'peor'} que la meta`;
};
