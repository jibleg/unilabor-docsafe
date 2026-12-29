import { monthNameEs } from '../analytical/analytical-shared';
import { CAPTURE_TIMEZONE, localToInstant } from '../analytical/capture-window.rules';
import type { MailMessage } from '../analytical/notify-messages';
import { todayInZone } from '../attendance/timezone';
import { nextPeriod, periodName, periodsOfYear, periodStatus, type PeriodRule } from './rules';

/** Qué se recuerda antes de que venza el plazo de captura, y con qué texto (sin base de datos). */

export const REMINDER_DAYS_BEFORE = 3;

export interface DuePeriod {
  /** AAAA-MM del primer mes. */
  period: string;
  /** AAAA-MM-DD, último día para capturar. */
  due_date: string;
}

/** Periodos ya terminados cuyo plazo vence en los próximos `REMINDER_DAYS_BEFORE` días (hoy incluido). */
export const periodsDueSoon = (rule: PeriodRule, now: Date): DuePeriod[] => {
  if (rule.due_days === null) return [];
  const today = todayInZone(CAPTURE_TIMEZONE, now);
  const year = Number(today.slice(0, 4));
  // El plazo llega a 365 días: un periodo del año pasado puede vencer en este.
  return [year - 1, year]
    .flatMap((item) => periodsOfYear(rule.frequency, item))
    .flatMap((period) => {
      const { state, in_progress, due_date } = periodStatus(rule, period, false, now);
      if (state !== 'OPEN' || in_progress || !due_date) return [];
      const daysLeft = (Date.parse(due_date) - Date.parse(today)) / 86_400_000;
      return daysLeft <= REMINDER_DAYS_BEFORE ? [{ period, due_date }] : [];
    });
};

/** Lo guardado antes de terminar el periodo es solo un avance: falta el dato final. */
export const isOnlyProgress = (rule: PeriodRule, period: string, updatedAt: Date): boolean =>
  updatedAt < localToInstant(`${nextPeriod(rule.frequency, period)}-01`, '00:00');

export interface ReminderItem extends DuePeriod {
  branch_indicator_id: number;
  number: number;
  name: string;
  frequency: PeriodRule['frequency'];
  branch_name: string;
  only_progress: boolean;
}

const dateText = (date: string) => `${Number(date.slice(8))} de ${monthNameEs(date.slice(0, 7)).replace(' ', ' de ')}`;

export const captureReminderMail = (name: string, items: ReminderItem[]): MailMessage => {
  const sorted = [...items].sort((a, b) => a.due_date.localeCompare(b.due_date) || a.branch_name.localeCompare(b.branch_name, 'es') || a.number - b.number);
  const one = sorted.length === 1;
  const lines = sorted.map(
    (item) =>
      `• ${item.number}. ${item.name} (${item.branch_name}, ${periodName(item.frequency, item.period)}) — vence el ${dateText(item.due_date)}${item.only_progress ? '; solo tiene el avance, falta el dato final' : ''}`,
  );
  return {
    subject: one ? `Indicador por capturar: vence el ${dateText(sorted[0]!.due_date)}` : `${sorted.length} indicadores por capturar: el primero vence el ${dateText(sorted[0]!.due_date)}`,
    body: [
      `Hola ${name || 'equipo'},`,
      one ? 'Está por vencer el plazo para capturar este indicador:' : 'Está por vencer el plazo para capturar estos indicadores:',
      lines.join('\n'),
      'Puede capturar hasta el final del día indicado. Después el periodo se bloquea y se necesita una autorización.',
      'Captúrelo en Calidad › Indicadores › Captura.',
      'Indicadores (SGC-REG-023) · SafeDoc',
    ].join('\n\n'),
  };
};
