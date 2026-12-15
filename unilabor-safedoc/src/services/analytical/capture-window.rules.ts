import type { WindowRule } from '../../schemas/analytical/capture-window.schema';
import { localMsToInstant } from '../attendance/timezone';
import { shiftMonth } from './analytical-shared';

/** Reglas puras del periodo de captura (sin base de datos). */

/** Dias y horas del periodo se entienden en la hora del centro de Mexico. */
export const CAPTURE_TIMEZONE = 'America/Mexico_City';

export interface ExtensionInfo {
  id: number;
  closes_at: Date;
  reason: string;
  opened_by_name: string | null;
}

export interface WindowStatus {
  /** OPEN = se puede capturar; UPCOMING = aun no abre; CLOSED = ya cerro. */
  state: 'OPEN' | 'UPCOMING' | 'CLOSED';
  /** Tramo vigente o, si no hay, el siguiente; terminado el periodo, el ultimo. */
  opens_at: Date;
  closes_at: Date;
  /** Cierre definitivo del periodo (en horario diario, el del ultimo dia). */
  period_closes_at: Date;
  /** Apertura extraordinaria vigente; manda sobre el periodo. */
  extension: ExtensionInfo | null;
}

/** 'AAAA-MM-DD' + 'HH:MM' en hora del centro de Mexico -> instante. */
export const localToInstant = (date: string, time: string): Date =>
  localMsToInstant(Date.parse(`${date}T${time}:00Z`), CAPTURE_TIMEZONE);

interface Session {
  opens_at: Date;
  closes_at: Date;
}

/**
 * Tramos en que se puede capturar el mes evaluado (caen en el mes siguiente):
 * uno solo si el horario es continuo, uno por dia si es diario.
 */
export const windowSessions = (rule: WindowRule, month: string): Session[] => {
  const captureMonth = shiftMonth(month, 1);
  const at = (day: number, time: string) => localToInstant(`${captureMonth}-${String(day).padStart(2, '0')}`, time);
  if (rule.schedule_mode === 'CONTINUOUS') {
    return [{ opens_at: at(rule.open_day, rule.open_time), closes_at: at(rule.close_day, rule.close_time) }];
  }
  return Array.from({ length: rule.close_day - rule.open_day + 1 }, (_, i) => ({
    opens_at: at(rule.open_day + i, rule.open_time),
    closes_at: at(rule.open_day + i, rule.close_time),
  }));
};

/** Estado de la captura del mes; null = el analito no tiene periodo (sin restriccion). */
export const windowStatus = (
  rule: WindowRule | null,
  extension: ExtensionInfo | null,
  month: string,
  now: Date,
): WindowStatus | null => {
  if (!rule) return null;
  const sessions = windowSessions(rule, month);
  const last = sessions[sessions.length - 1]!;
  const current = sessions.find((session) => now < session.closes_at) ?? last;
  const live = extension && now < extension.closes_at ? extension : null;
  const inSession = now >= current.opens_at && now < current.closes_at;
  const state = live || inSession ? 'OPEN' : now < current.opens_at ? 'UPCOMING' : 'CLOSED';
  return { state, ...current, period_closes_at: last.closes_at, extension: live };
};

/** «10 dic 2026, 15:00» en hora del centro. */
export const instantLabel = (instant: Date): string =>
  `${instant.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: CAPTURE_TIMEZONE })}, ${instant.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: CAPTURE_TIMEZONE })}`;
