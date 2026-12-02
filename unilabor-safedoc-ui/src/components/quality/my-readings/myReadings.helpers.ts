import type { MyReading } from '../../../types/models';

// Reglas del tablero «Mis lecturas»: en qué grupo cae cada lectura, qué tan
// urgente es y cómo se describe su plazo. Puras: reciben la hora de referencia.

/** Horas antes del vencimiento en que una lectura se marca como urgente. */
export const URGENT_HOURS = 24;

export type MyReadingGroup = 'todo' | 'sign' | 'expired' | 'signed';

export const groupOf = (reading: MyReading): MyReadingGroup | null => {
  switch (reading.status) {
    case 'pending':
    case 'in_progress':
      return 'todo';
    case 'read':
      return 'sign';
    case 'expired':
      return 'expired';
    case 'signed':
      return 'signed';
    default:
      return null;
  }
};

export const pagesPercent = (reading: MyReading): number =>
  reading.pages_total > 0 ? Math.min(100, Math.round((reading.pages_seen_count / reading.pages_total) * 100)) : 0;

export type DeadlineTone = 'overdue' | 'urgent' | 'soon' | 'calm' | 'none';

export interface DeadlineInfo {
  tone: DeadlineTone;
  /** «Vence en 5 h», «Venció hace 2 d», «Sin plazo». */
  label: string;
}

export const deadlineInfo = (reading: MyReading, now: number): DeadlineInfo => {
  if (reading.status === 'signed') return { tone: 'none', label: 'Firmado' };
  if (!reading.deadline_at) return { tone: 'none', label: 'Sin plazo' };
  const hours = (new Date(reading.deadline_at).getTime() - now) / 3_600_000;
  const span = (value: number) => (value < 1 ? 'menos de 1 h' : value < 48 ? `${Math.round(value)} h` : `${Math.round(value / 24)} d`);
  if (hours < 0 || reading.status === 'expired') return { tone: 'overdue', label: `Venció hace ${span(Math.abs(hours))}` };
  if (hours <= URGENT_HOURS) return { tone: 'urgent', label: `Vence en ${span(hours)}` };
  if (hours <= 72) return { tone: 'soon', label: `Vence en ${span(hours)}` };
  return { tone: 'calm', label: `Vence en ${span(hours)}` };
};

/** Requiere atención: vencida, por firmar o con el plazo a punto de terminar. */
export const needsAttention = (reading: MyReading, now: number): boolean => {
  const group = groupOf(reading);
  if (group === 'expired' || group === 'sign') return true;
  return group === 'todo' && deadlineInfo(reading, now).tone === 'urgent';
};

const GROUP_RANK: Record<MyReadingGroup, number> = { expired: 0, sign: 1, todo: 2, signed: 3 };

/** Orden del tablero: primero lo que urge, luego el plazo más próximo. */
export const compareReadings = (left: MyReading, right: MyReading): number => {
  const leftGroup = groupOf(left);
  const rightGroup = groupOf(right);
  const rank = (group: MyReadingGroup | null) => (group === null ? 9 : GROUP_RANK[group]);
  if (rank(leftGroup) !== rank(rightGroup)) return rank(leftGroup) - rank(rightGroup);
  if (leftGroup === 'signed') return (right.signed_at ?? '').localeCompare(left.signed_at ?? '');
  return (left.deadline_at ?? '9999').localeCompare(right.deadline_at ?? '9999');
};

export interface MyReadingsSummary {
  total: number;
  todo: number;
  inProgress: number;
  sign: number;
  expired: number;
  signed: number;
  /** % firmado sobre lo asignado (sin canceladas). */
  rate: number;
}

export const summarize = (readings: MyReading[]): MyReadingsSummary => {
  const counted = readings.filter((reading) => groupOf(reading) !== null);
  const count = (group: MyReadingGroup) => counted.filter((reading) => groupOf(reading) === group).length;
  const signed = count('signed');
  return {
    total: counted.length,
    todo: count('todo'),
    inProgress: counted.filter((reading) => reading.status === 'in_progress').length,
    sign: count('sign'),
    expired: count('expired'),
    signed,
    rate: counted.length > 0 ? Math.round((signed / counted.length) * 100) : 0,
  };
};

/** Saludo según la hora local. */
export const greeting = (now: number): string => {
  const hour = new Date(now).getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
};

/** Tarjetas destacadas en «Requiere tu atención» (una fila); el resto va a la agenda. */
export const ATTENTION_CARDS = 3;

export type AgendaBucket = 'overdue' | 'day' | 'week' | 'later' | 'none';

export const AGENDA_BUCKETS: Array<{ key: AgendaBucket; label: string }> = [
  { key: 'overdue', label: 'Vencidas' },
  { key: 'day', label: 'Próximas 24 h' },
  { key: 'week', label: 'Esta semana' },
  { key: 'later', label: 'Más adelante' },
  { key: 'none', label: 'Sin plazo' },
];

/** En qué tramo de la agenda cae una lectura pendiente según su plazo. */
export const agendaBucketOf = (reading: MyReading, now: number): AgendaBucket => {
  if (reading.status === 'expired') return 'overdue';
  if (!reading.deadline_at) return 'none';
  const hours = (new Date(reading.deadline_at).getTime() - now) / 3_600_000;
  if (hours < 0) return 'overdue';
  if (hours <= URGENT_HOURS) return 'day';
  if (hours <= 24 * 7) return 'week';
  return 'later';
};
