import type { Direction, Frequency, IndicatorKind } from '../../schemas/quality-indicators.schema';
import { monthNameEs, shiftMonth } from '../analytical/analytical-shared';
import { localToInstant } from '../analytical/capture-window.rules';

/**
 * Reglas puras de los indicadores del SGC (sin base de datos). Un periodo se
 * identifica por su primer mes 'AAAA-MM', sea mes, trimestre o año.
 */

const MONTHS_IN: Record<Frequency, number> = { MONTHLY: 1, QUARTERLY: 3, ANNUAL: 12 };

export const isPeriodStart = (frequency: Frequency, period: string): boolean =>
  (Number(period.slice(5)) - 1) % MONTHS_IN[frequency] === 0;

/** Periodos del año, del primero al último. */
export const periodsOfYear = (frequency: Frequency, year: number): string[] =>
  Array.from({ length: 12 / MONTHS_IN[frequency] }, (_, i) => shiftMonth(`${year}-01`, i * MONTHS_IN[frequency]));

/** Primer mes posterior al periodo. */
export const nextPeriod = (frequency: Frequency, period: string): string => shiftMonth(period, MONTHS_IN[frequency]);
/** Último mes del periodo: decide la meta que le toca. */
export const lastMonth = (frequency: Frequency, period: string): string => shiftMonth(period, MONTHS_IN[frequency] - 1);

/** «agosto 2026», «tercer trimestre 2026» o «2026». */
export const periodName = (frequency: Frequency, period: string): string => {
  if (frequency === 'MONTHLY') return monthNameEs(period);
  if (frequency === 'ANNUAL') return period.slice(0, 4);
  const ordinal = ['primer', 'segundo', 'tercer', 'cuarto'][(Number(period.slice(5)) - 1) / 3];
  return `${ordinal} trimestre ${period.slice(0, 4)}`;
};

/** Redondeo a un decimal, como se lee en la ficha (evita errores binarios tipo 1.005). */
export const round1 = (value: number): number => Math.round((value + Number.EPSILON) * 10 + 1e-9) / 10;

/**
 * Resultado redondeado a un decimal; con él se compara la meta. Sin casos (0 de 0)
 * vale 0 cuando menos es mejor (un mes sin quejas) y no se evalúa en los demás.
 */
export const computeValue = (kind: IndicatorKind, direction: Direction, numerator: number, denominator: number | null): number | null => {
  if (kind === 'COUNT') return round1(numerator);
  if (!denominator) return direction === 'LOWER' ? 0 : null;
  return round1((numerator / denominator) * (kind === 'PERCENT' ? 100 : 1));
};

export type Light = 'GREEN' | 'YELLOW' | 'RED';

export interface Evaluation {
  light: Light | null;
  /** Cumplimiento de la meta en %; 100 o más = cumplida. */
  compliance: number | null;
}

/** Semáforo: verde si cumple la meta; amarillo desde `yellowFrom` % de cumplimiento; si no, rojo. */
export const evaluate = (direction: Direction, value: number | null, target: number | null, yellowFrom: number): Evaluation => {
  if (value === null || target === null) return { light: null, compliance: null };
  const met = direction === 'HIGHER' ? value >= target : value <= target;
  let compliance: number;
  if (direction === 'HIGHER') compliance = target ? (value / target) * 100 : 100;
  else compliance = met ? 100 : (target / value) * 100;
  const light = met ? 'GREEN' : compliance >= yellowFrom ? 'YELLOW' : 'RED';
  return { light, compliance: round1(compliance) };
};

/** Error de captura, o null si los números son posibles. */
export const amountsError = (kind: IndicatorKind, numerator: number, denominator: number | null): string | null => {
  if (kind === 'COUNT') {
    if (denominator !== null) return 'Este indicador no lleva denominador.';
    return Number.isInteger(numerator) ? null : 'Capture un número entero.';
  }
  if (denominator === null) return 'Capture el denominador.';
  if (!Number.isInteger(denominator)) return 'El denominador debe ser un número entero.';
  if (kind === 'PERCENT') {
    if (!Number.isInteger(numerator)) return 'El numerador debe ser un número entero.';
    if (numerator > denominator) return 'El numerador no puede ser mayor que el denominador.';
  } else if (!denominator && numerator) return 'El denominador no puede ser cero si hay numerador.';
  return null;
};

export interface Accumulated extends Evaluation {
  numerator: number;
  denominator: number | null;
  value: number | null;
  target: number | null;
}

/**
 * Acumulado del año, como el tablero del Excel: suma de numeradores entre suma de
 * denominadores, contra la meta del último periodo capturado. La suma de varios
 * conteos no se compara con la meta de un solo periodo.
 */
export const accumulate = (
  rule: { kind: IndicatorKind; direction: Direction; frequency: Frequency; yellow_from: number },
  captured: Array<{ numerator: number; denominator: number | null; target: number | null }>,
): Accumulated | null => {
  const last = captured[captured.length - 1];
  if (!last) return null;
  const numerator = captured.reduce((total, item) => total + item.numerator, 0);
  const denominator = rule.kind === 'COUNT' ? null : captured.reduce((total, item) => total + (item.denominator ?? 0), 0);
  const target = rule.kind === 'COUNT' && rule.frequency !== 'ANNUAL' ? null : last.target;
  const value = computeValue(rule.kind, rule.direction, numerator, denominator);
  return { numerator, denominator, value, target, ...evaluate(rule.direction, value, target, rule.yellow_from) };
};

export interface PeriodRule {
  frequency: Frequency;
  allow_progress: boolean;
  due_days: number | null;
  /** AAAA-MM desde el que se mide. */
  start_month: string;
}

/** BEFORE_START = aún no se medía; FUTURE = no ha terminado; OPEN = se captura; CLOSED = venció el plazo. */
export type PeriodState = 'BEFORE_START' | 'FUTURE' | 'OPEN' | 'CLOSED';

export interface PeriodStatus {
  state: PeriodState;
  /** Abierto antes de terminar: lo que se captura es el avance. */
  in_progress: boolean;
  /** Último día para capturar (AAAA-MM-DD); null = sin límite. */
  due_date: string | null;
}

const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Estado del periodo en hora del centro. El plazo son días naturales después del fin del periodo. */
export const periodStatus = (rule: PeriodRule, period: string, hasUnlock: boolean, now: Date): PeriodStatus => {
  const after = `${nextPeriod(rule.frequency, period)}-01`;
  const due_date = rule.due_days === null ? null : addDays(after, rule.due_days - 1);
  const at = (date: string) => localToInstant(date, '00:00');
  const status = (state: PeriodState, in_progress = false): PeriodStatus => ({ state, in_progress, due_date });

  if (lastMonth(rule.frequency, period) < rule.start_month) return status('BEFORE_START');
  if (now < at(after)) {
    return rule.allow_progress && now >= at(`${period}-01`) ? status('OPEN', true) : status('FUTURE');
  }
  if (due_date === null || hasUnlock || now < at(addDays(due_date, 1))) return status('OPEN');
  return status('CLOSED');
};

/** Meta vigente al cierre del periodo. `targets` puede venir en cualquier orden. */
export const targetFor = (targets: Array<{ target: number; valid_from: string }>, frequency: Frequency, period: string): number | null => {
  const last = lastMonth(frequency, period);
  const valid = targets.filter((item) => item.valid_from <= last).sort((a, b) => b.valid_from.localeCompare(a.valid_from));
  return valid[0]?.target ?? null;
};

/** Aviso si el trimestre no cuadra con la suma de sus meses; null si cuadra o aún no hay trimestre. */
export const reconcileQuarter = (
  quarter: string,
  quarterTotal: number | null,
  /** Denominador capturado por mes. */
  months: Map<string, number>,
  names: { quarterly: string; monthly: string; subject: string },
): string | null => {
  if (quarterTotal === null) return null;
  const keys = [0, 1, 2].map((i) => shiftMonth(quarter, i));
  const missing = keys.filter((key) => !months.has(key));
  const sum = keys.reduce((total, key) => total + (months.get(key) ?? 0), 0);
  if (sum === quarterTotal) return null;
  const pending = missing.length
    ? ` Falta capturar ${missing.map((key) => monthNameEs(key).split(' ')[0]).join(', ')}.`
    : '';
  const label = periodName('QUARTERLY', quarter);
  return `${label[0]!.toUpperCase()}${label.slice(1)}: ${quarterTotal} ${names.subject} en «${names.quarterly}» y ${sum} en «${names.monthly}».${pending}`;
};
