import type { VacationIncident } from '../../../../types/vacations';
import { fmtDate } from '../vacationFormat';

export type AuthorizedMoment = 'current' | 'upcoming' | 'past';

export interface AuthorizedPeriod {
  id: number;
  dates: string;
  days: number;
  type: 'vacation' | 'collective' | 'rest';
  folio: string | null;
  moment: AuthorizedMoment;
}

/** «lun 04/01/2027». */
const withWeekday = (date: string): string =>
  `${new Date(`${date}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '')} ${fmtDate(date)}`;

const momentOf = (item: VacationIncident, today: string): AuthorizedMoment => {
  if (item.end_date < today) return 'past';
  return item.start_date > today ? 'upcoming' : 'current';
};

const typeOf = (item: VacationIncident): AuthorizedPeriod['type'] => {
  if (item.type === 'company_rest') return 'rest';
  return item.kind === 'collective' ? 'collective' : 'vacation';
};

/** Periodos autorizados del colaborador: en curso y por venir del más próximo al más lejano; al final los ya disfrutados, del más reciente al más antiguo. */
export const authorizedPeriods = (incidents: readonly VacationIncident[], today: string): AuthorizedPeriod[] => {
  const authorized = incidents.filter((item) => item.status === 'authorized');
  const ahead = authorized.filter((item) => item.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const past = authorized.filter((item) => item.end_date < today).sort((a, b) => b.start_date.localeCompare(a.start_date));
  return [...ahead, ...past].map((item) => ({
    id: item.id,
    dates: item.start_date === item.end_date ? withWeekday(item.start_date) : `${withWeekday(item.start_date)} al ${withWeekday(item.end_date)}`,
    days: item.days ?? 0,
    type: typeOf(item),
    folio: item.folio,
    moment: momentOf(item, today),
  }));
};
