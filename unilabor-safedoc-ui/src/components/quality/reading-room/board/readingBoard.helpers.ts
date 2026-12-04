import type { BoardCollaborator, ReadingBoardOrigin, ReadingStatusCounts } from '../../../../types/models';

// Reglas del tablero de la Sala de Lectura: segmentos de estado, agregados por
// área y la «situación» de cada colaborador. Puras, sin React.

export type CountKey = 'signed' | 'read' | 'in_progress' | 'pending' | 'expired';

/** Orden de los segmentos en las barras: de lo cumplido a lo que requiere acción. */
export const STATUS_SEGMENTS: Array<{ key: CountKey; label: string; bar: string; dot: string }> = [
  { key: 'signed', label: 'Firmadas', bar: 'bg-emerald-500', dot: 'bg-emerald-500' },
  { key: 'read', label: 'Falta firmar', bar: 'bg-sky-500', dot: 'bg-sky-500' },
  { key: 'in_progress', label: 'En lectura', bar: 'bg-amber-400', dot: 'bg-amber-400' },
  { key: 'pending', label: 'Sin iniciar', bar: 'bg-slate-300', dot: 'bg-slate-300' },
  { key: 'expired', label: 'Vencidas', bar: 'bg-rose-500', dot: 'bg-rose-500' },
];

/** Calidad primero: es lo que Calidad gestiona; Inducción se consulta (la gestiona RH). */
export const ORIGIN_OPTIONS: Array<{ value: ReadingBoardOrigin; label: string; hint: string }> = [
  { value: 'quality', label: 'Calidad', hint: 'Lecturas asignadas por Calidad desde la Sala de lectura' },
  { value: 'induction', label: 'Inducción', hint: 'Lecturas generadas por la Inducción de RH: solo consulta, las gestiona RH' },
  { value: 'all', label: 'Todas', hint: 'Lecturas de Calidad y de Inducción juntas' },
];

export const emptyCounts = (): ReadingStatusCounts => ({
  total: 0,
  signed: 0,
  read: 0,
  in_progress: 0,
  pending: 0,
  expired: 0,
  due_soon: 0,
  extendable_expired: 0,
});

export const addCounts = (target: ReadingStatusCounts, source: ReadingStatusCounts): ReadingStatusCounts => ({
  total: target.total + source.total,
  signed: target.signed + source.signed,
  read: target.read + source.read,
  in_progress: target.in_progress + source.in_progress,
  pending: target.pending + source.pending,
  expired: target.expired + source.expired,
  due_soon: target.due_soon + source.due_soon,
  extendable_expired: target.extendable_expired + source.extendable_expired,
});

/** % de lecturas firmadas: el avance que importa. */
export const signedRate = (counts: ReadingStatusCounts): number =>
  counts.total > 0 ? Math.round((counts.signed / counts.total) * 100) : 0;

/** Lecturas que todavía piden algo del colaborador (sin firmar, vencidas o no). */
export const openCount = (counts: ReadingStatusCounts): number => counts.total - counts.signed;

export const NO_AREA = 'Sin área';

export interface AreaSummary {
  area: string;
  people: number;
  counts: ReadingStatusCounts;
}

/** Suma por área; las áreas con más vencidas y menor avance van primero. */
export const summarizeByArea = (collaborators: BoardCollaborator[]): AreaSummary[] => {
  const byArea = new Map<string, AreaSummary>();
  for (const person of collaborators) {
    if (person.counts.total === 0) continue;
    const area = person.area?.trim() || NO_AREA;
    const current = byArea.get(area) ?? { area, people: 0, counts: emptyCounts() };
    byArea.set(area, { area, people: current.people + 1, counts: addCounts(current.counts, person.counts) });
  }
  return [...byArea.values()].sort(
    (left, right) =>
      right.counts.expired - left.counts.expired ||
      signedRate(left.counts) - signedRate(right.counts) ||
      left.area.localeCompare(right.area, 'es'),
  );
};

export const sumCounts = (collaborators: BoardCollaborator[]): ReadingStatusCounts =>
  collaborators.reduce((total, person) => addCounts(total, person.counts), emptyCounts());

/** Situación de un colaborador, de lo más urgente a lo resuelto. */
export type CollaboratorSituation = 'expired' | 'due_soon' | 'open' | 'complete' | 'none';

export const SITUATION_META: Record<CollaboratorSituation, { label: string; tone: string }> = {
  expired: { label: 'Con vencidas', tone: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/15' },
  due_soon: { label: 'Vence pronto', tone: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/15' },
  open: { label: 'En curso', tone: 'bg-sky-50 text-sky-700 ring-1 ring-sky-600/15' },
  complete: { label: 'Al día', tone: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15' },
  none: { label: 'Sin lecturas', tone: 'bg-slate-50 text-slate-600 ring-1 ring-slate-500/15' },
};

export const situationOf = (counts: ReadingStatusCounts): CollaboratorSituation => {
  if (counts.total === 0) return 'none';
  if (counts.expired > 0) return 'expired';
  if (counts.due_soon > 0) return 'due_soon';
  if (openCount(counts) > 0) return 'open';
  return 'complete';
};

const SITUATION_RANK: Record<CollaboratorSituation, number> = { expired: 0, due_soon: 1, open: 2, none: 3, complete: 4 };

/** Orden por defecto de la lista de colaboradores: primero quien requiere atención. */
export const compareByAttention = (left: BoardCollaborator, right: BoardCollaborator): number =>
  SITUATION_RANK[situationOf(left.counts)] - SITUATION_RANK[situationOf(right.counts)] ||
  right.counts.expired - left.counts.expired ||
  openCount(right.counts) - openCount(left.counts) ||
  left.full_name.localeCompare(right.full_name, 'es');

/** Fecha corta (dd/mm/aaaa) en hora local. */
export const formatDay = (value: string | null): string =>
  value ? new Date(value).toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

/** «hace 3 h», «en 2 d»: plazo relativo para ver de un vistazo qué urge. */
export const relativeDeadline = (value: string | null, now: number): string => {
  if (!value) return '—';
  const diffHours = (new Date(value).getTime() - now) / 3_600_000;
  const abs = Math.abs(diffHours);
  const span = abs < 1 ? 'menos de 1 h' : abs < 48 ? `${Math.round(abs)} h` : `${Math.round(abs / 24)} d`;
  return diffHours >= 0 ? `en ${span}` : `hace ${span}`;
};
