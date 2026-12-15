import type { SheetItem } from '../../../api/service.api-analytical';
import type { WindowRule, WindowStatus } from '../../../api/service.api-analytical-windows';

const TIMEZONE = 'America/Mexico_City';
const pad = (value: number) => String(value).padStart(2, '0');

/** «10 dic 2026, 15:00» en hora del centro de México. */
export const instantLabel = (iso: string) => {
  const date = new Date(iso);
  const day = date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIMEZONE });
  const time = date.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TIMEZONE });
  return `${day}, ${time}`;
};

/** «Día 5, 09:00». */
export const dayTimeLabel = (day: number, time: string) => `Día ${day}, ${time}`;

/** «Continuo» o «Diario, 09:00 a 15:00». */
export const scheduleLabel = (rule: WindowRule) =>
  rule.schedule_mode === 'DAILY' ? `Diario, ${rule.open_time} a ${rule.close_time}` : 'Continuo';

/** Mes en que se captura el mes evaluado: el siguiente ('AAAA-MM'). */
export const captureMonthOf = (month: string) => {
  const [year, m] = month.split('-').map(Number) as [number, number];
  return m === 12 ? `${year + 1}-01` : `${year}-${pad(m + 1)}`;
};

/** Mensaje de error del periodo, o null si es válido. */
export const ruleError = (rule: WindowRule): string | null => {
  const validDay = (day: number) => Number.isInteger(day) && day >= 1 && day <= 28;
  if (!validDay(rule.open_day) || !validDay(rule.close_day)) return 'Los días van del 1 al 28.';
  if (!rule.open_time || !rule.close_time) return 'Indique la hora de apertura y la de cierre.';
  if (rule.close_day < rule.open_day) return 'El día de cierre no puede ser anterior al de apertura.';
  const spansDays = rule.schedule_mode === 'CONTINUOUS' && rule.open_day < rule.close_day;
  if (!spansDays && rule.close_time <= rule.open_time) return 'La hora de cierre debe ser posterior a la de apertura.';
  return null;
};

/** El periodo permite capturar ahora (o el analito no tiene periodo). */
export const isWindowOpen = (status: WindowStatus | null) => status === null || status.state === 'OPEN';

/** Se puede capturar: el registro no está en firma ni cerrado y el periodo está abierto. */
export const isCaptureOpen = (item: Pick<SheetItem, 'locked' | 'window'>) => !item.locked && isWindowOpen(item.window);
