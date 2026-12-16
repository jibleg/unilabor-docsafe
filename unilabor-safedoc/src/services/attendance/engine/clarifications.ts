import { addDays, isoWeekday, type DateString } from './time';
import type { AttendanceSettings } from './settings';

/** Plazo para pedir aclaraciones sobre un dia. PURO: los festivos se reciben. */

export type DeadlineRule = Pick<AttendanceSettings, 'clarification_days' | 'clarification_day_type' | 'default_workdays'>;

/** Dias que hay que cargar de festivos despues de la fecha para poder calcular cualquier plazo. */
export const DEADLINE_LOOKAHEAD_DAYS = 200;

const counts = (date: DateString, rule: DeadlineRule, holidays: ReadonlySet<string>): boolean => {
  if (rule.clarification_day_type === 'calendar') return true;
  return isoWeekday(date) <= (rule.default_workdays === 'mon_fri' ? 5 : 6) && !holidays.has(date);
};

/** Ultimo dia para pedir la aclaracion; el conteo empieza al dia siguiente del registro. */
export const clarificationDeadline = (workDate: DateString, rule: DeadlineRule, holidays: ReadonlySet<string>): DateString => {
  let date = workDate;
  let remaining = rule.clarification_days;
  for (let step = 0; remaining > 0 && step < DEADLINE_LOOKAHEAD_DAYS; step += 1) {
    date = addDays(date, 1);
    if (counts(date, rule, holidays)) remaining -= 1;
  }
  return date;
};

/** Dias (del tipo configurado) que faltan para el limite; 0 = vence hoy; null = ya vencio. */
export const daysUntilDeadline = (today: DateString, deadline: DateString, rule: DeadlineRule, holidays: ReadonlySet<string>): number | null => {
  if (today > deadline) return null;
  let total = 0;
  for (let date = addDays(today, 1); date <= deadline; date = addDays(date, 1)) if (counts(date, rule, holidays)) total += 1;
  return total;
};
