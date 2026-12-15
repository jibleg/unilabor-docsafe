import type { CaptureItem, CatalogIndicator, Direction, Frequency, IndicatorKind, Light, PeriodItem } from '../../../api/service.api-quality-indicators';

/** Textos y reglas de presentación de los indicadores del SGC (funciones puras). */

export const EYEBROW = 'Indicadores · SGC-REG-023';
export const PROCESSES = ['Global', 'Preexamen', 'Examen', 'Postexamen', 'Procesos de apoyo', 'Mejora continua'];
export const FREQUENCY_LABEL: Record<Frequency, string> = { MONTHLY: 'Mensual', QUARTERLY: 'Trimestral', ANNUAL: 'Anual' };
export const KIND_LABEL: Record<IndicatorKind, string> = { PERCENT: 'Porcentaje', AVERAGE: 'Promedio', COUNT: 'Conteo' };

export const LIGHTS: Record<Light, { label: string; dot: string; chip: string }> = {
  GREEN: { label: 'Meta cumplida', dot: 'bg-emerald-600', chip: 'bg-emerald-50 text-emerald-800' },
  YELLOW: { label: 'Cerca de la meta', dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-900' },
  RED: { label: 'Meta no cumplida', dot: 'bg-rose-600', chip: 'bg-rose-50 text-rose-800' },
};

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** «Agosto», «T3 · jul–sep» o «Año 2026». */
export const periodLabel = (frequency: Frequency, period: string): string => {
  const index = Number(period.slice(5)) - 1;
  if (frequency === 'ANNUAL') return `Año ${period.slice(0, 4)}`;
  if (frequency === 'MONTHLY') return MONTHS[index]!;
  const short = (i: number) => MONTHS[i]!.slice(0, 3).toLowerCase();
  return `T${index / 3 + 1} · ${short(index)}–${short(index + 2)}`;
};

/** 'AAAA-MM' -> «ene 2026». */
export const monthText = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]!.slice(0, 3).toLowerCase()} ${month.slice(0, 4)}`;

export const dayText = (date: string) =>
  new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
export const instantText = (iso: string) => new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

export const numberText = (value: number, digits = 2) => value.toLocaleString('es-MX', { maximumFractionDigits: digits });

/** Resultado como se lee en la ficha: «3.0 %», «6.0 días» o «4». */
export const valueText = (kind: IndicatorKind, unit: string, value: number | null): string => {
  if (value === null) return 'Sin casos';
  const digits = kind === 'COUNT' ? 0 : 1;
  const text = value.toLocaleString('es-MX', { minimumFractionDigits: digits, maximumFractionDigits: 1 });
  return unit ? `${text} ${unit}` : text;
};

/** «≥ 95 %» o «≤ 10 días». */
export const targetText = (item: { direction: Direction; unit: string }, target: number | null): string =>
  target === null ? 'Sin meta' : `${item.direction === 'HIGHER' ? '≥' : '≤'} ${numberText(target)}${item.unit ? ` ${item.unit}` : ''}`;

/** Meta que aplica en un mes. */
export const currentTarget = (indicator: CatalogIndicator, month: string): number | null =>
  indicator.targets.find((row) => row.valid_from <= month)?.target ?? null;

/** Igual que el servidor: redondeo a un decimal antes de comparar con la meta. */
const round1 = (value: number) => Math.round((value + Number.EPSILON) * 10 + 1e-9) / 10;

export const previewValue = (kind: IndicatorKind, direction: Direction, numerator: number, denominator: number | null): number | null => {
  if (kind === 'COUNT') return round1(numerator);
  if (!denominator) return direction === 'LOWER' ? 0 : null;
  return round1((numerator / denominator) * (kind === 'PERCENT' ? 100 : 1));
};

export const previewLight = (direction: Direction, value: number | null, target: number | null, yellowFrom: number): Light | null => {
  if (value === null || target === null) return null;
  if (direction === 'HIGHER' ? value >= target : value <= target) return 'GREEN';
  return (direction === 'HIGHER' ? value / target : target / value) * 100 >= yellowFrom ? 'YELLOW' : 'RED';
};

/** Número escrito por la persona: acepta «1,066» y espacios; null si no es válido o es negativo. */
export const parseAmount = (text: string): number | null => {
  const clean = text.replace(/[\s,]/g, '');
  return /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : null;
};

/** Error de los números escritos, o null. */
export const amountsError = (item: Pick<CaptureItem, 'kind'>, numerator: number | null, denominator: number | null): string | null => {
  if (numerator === null) return 'Escriba el numerador con números.';
  if (item.kind !== 'AVERAGE' && !Number.isInteger(numerator)) return 'El numerador debe ser un número entero.';
  if (item.kind === 'COUNT') return null;
  if (denominator === null || !Number.isInteger(denominator)) return 'Escriba el denominador como número entero.';
  if (item.kind === 'PERCENT' && numerator > denominator) return 'El numerador no puede ser mayor que el denominador.';
  if (!denominator && numerator) return 'El denominador no puede ser cero si hay numerador.';
  return null;
};

/** Terminó, está dentro de plazo y nadie lo ha capturado. */
export const isPending = (period: PeriodItem) => period.state === 'OPEN' && !period.result && !period.in_progress;
export const isOverdue = (period: PeriodItem) => period.state === 'CLOSED' && !period.result;

/** Periodo con el que se abre un indicador: el pendiente más antiguo y, si no hay, el último que se puede ver. */
export const initialPeriod = (item: CaptureItem): string => {
  const { periods } = item;
  const usable = periods.filter((period) => period.state === 'OPEN' || period.result);
  return (periods.find(isPending) ?? usable[usable.length - 1] ?? periods.find((period) => period.state !== 'BEFORE_START') ?? periods[0]!).period;
};

/** «UNILABOR CENTRO» -> «CENTRO». */
export const branchLabel = (name: string) => name.replace(/^unilabor\s+/i, '');
