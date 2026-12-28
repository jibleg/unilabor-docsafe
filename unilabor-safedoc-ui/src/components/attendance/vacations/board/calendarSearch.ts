import type { CalendarPerson } from '../../../../types/vacations';
import { matchesSearch, normalizeSearch } from '../../../../utils/search';

export type PeopleByDay = Record<string, CalendarPerson[]>;

/**
 * Deja en cada día solo a los colaboradores cuyo nombre contiene todas las
 * palabras buscadas, sin importar acentos ni orden. Sin texto, devuelve todo.
 */
export const filterPeopleByName = (people: PeopleByDay, term: string): PeopleByDay => {
  const words = normalizeSearch(term).split(' ').filter(Boolean);
  if (words.length === 0) return people;
  const result: PeopleByDay = {};
  for (const [date, list] of Object.entries(people)) {
    const matches = list.filter((person) => words.every((word) => matchesSearch(word, person.full_name)));
    if (matches.length) result[date] = matches;
  }
  return result;
};
