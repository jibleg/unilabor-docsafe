import { describe, expect, it } from 'vitest';
import type { CalendarPerson } from '../../../../types/vacations';
import { filterPeopleByName } from './calendarSearch';

const person = (employee_id: number, full_name: string) => ({ employee_id, full_name, status: 'approved' }) as CalendarPerson;
const people = {
  '2027-01-22': [person(1, 'Mariana Salvador Díaz')],
  '2027-01-23': [person(2, 'Mariana Bustillos Gómez'), person(3, 'Nury Luna Montejo')],
};

describe('filterPeopleByName', () => {
  it('sin texto devuelve el calendario completo', () => {
    expect(filterPeopleByName(people, '   ')).toBe(people);
  });

  it('busca sin acentos y con las palabras en cualquier orden', () => {
    for (const term of ['gomez mariana', 'GÓMEZ', 'mariana  bust']) {
      expect(filterPeopleByName(people, term)).toEqual({ '2027-01-23': [people['2027-01-23'][0]] });
    }
  });

  it('conserva todos los días de quienes coinciden y nada si nadie coincide', () => {
    expect(Object.keys(filterPeopleByName(people, 'mariana'))).toEqual(['2027-01-22', '2027-01-23']);
    expect(filterPeopleByName(people, 'pedro')).toEqual({});
  });
});
