import { describe, expect, it } from 'vitest';
import type { ManagedUser } from '../../../types/models';
import { NO_ACCESS, NO_CATEGORIES, documentScope, filterUsers, userFilters } from './usersModel';

const user = (id: string, role: string, modules: string[], categories = 0) =>
  ({
    id, role, full_name: `Persona ${id}`, email: `${id}@x.mx`, is_active: true,
    modules: modules.map((code) => ({ code, name: code, role, is_active: true })),
    categories: Array.from({ length: categories }, (_, i) => ({ id: i + 1, name: `C${i}` })),
  }) as ManagedUser;

describe('usersModel', () => {
  it('dice qué documentos ve según el tipo de cuenta y sus categorías', () => {
    expect(documentScope(user('a', 'VIEWER', ['RH']))).toBeNull();
    expect(documentScope(user('a', 'VIEWER', ['QUALITY']))).toEqual({ text: 'Sin categorías', missing: true });
    expect(documentScope(user('a', 'VIEWER', ['QUALITY'], 1))?.text).toBe('1 categoría');
    expect(documentScope(user('a', 'EDITOR', ['QUALITY']))?.text).toBe('Todas las categorías');
    expect(documentScope(user('a', 'EDITOR', ['QUALITY'], 2))?.text).toBe('2 categorías');
    expect(documentScope(user('a', 'ADMIN', ['QUALITY'], 2))?.text).toBe('Todas las categorías');
  });

  it('ofrece solo filtros con alguien y filtra por módulo, faltantes y texto', () => {
    const users = [user('a', 'VIEWER', ['QUALITY']), user('b', 'ADMIN', ['RH']), user('c', 'VIEWER', [])];
    expect(userFilters(users).map(({ key, count }) => [key, count])).toEqual([['QUALITY', 1], ['RH', 1], [NO_ACCESS, 1], [NO_CATEGORIES, 1]]);
    expect(filterUsers(users, '', 'RH').map((u) => u.id)).toEqual(['b']);
    expect(filterUsers(users, '', NO_ACCESS).map((u) => u.id)).toEqual(['c']);
    expect(filterUsers(users, 'persona C', null).map((u) => u.id)).toEqual(['c']);
  });
});
