import type { ManagedUser } from '../../../types/models';
import { normalizeRole } from '../../../utils/roles';
import { matchesSearch } from '../../../utils/search';
import { MODULE_ORDER } from '../../brand/moduleVisuals';
import { moduleInfo, plural } from '../roles/rolesModel';

/** Textos y filtros de la pantalla de personal (funciones puras). */

/** Tipo de cuenta: decide qué documentos de Calidad ve; el acceso a los módulos lo dan los roles. */
export const ACCOUNT_TYPES = [
  { value: 'VIEWER', label: 'Visualizador', help: 'Ve los documentos vigentes de sus categorías. Sin categorías no ve ninguno.' },
  { value: 'EDITOR', label: 'Editor', help: 'Ve los documentos de sus categorías o, si no tiene asignadas, los de todas.' },
  { value: 'ADMIN', label: 'Administrador', help: 'Ve los documentos de todas las categorías; no hace falta asignárselas.' },
] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number]['value'];

export const accountTypeOf = (role: string): AccountType =>
  ACCOUNT_TYPES.find((type) => type.value === normalizeRole(role))?.value ?? 'VIEWER';

export const accountTypeLabel = (role: string) => ACCOUNT_TYPES.find((type) => type.value === accountTypeOf(role))!.label;

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Qué documentos de Calidad ve la persona; null si no entra a Calidad. */
export const documentScope = (user: ManagedUser): { text: string; missing: boolean } | null => {
  if (!user.modules?.some((module) => module.code === 'QUALITY')) return null;
  const count = user.categories?.length ?? 0;
  const type = accountTypeOf(user.role);
  if (type === 'ADMIN' || (type === 'EDITOR' && !count)) return { text: 'Todas las categorías', missing: false };
  return count ? { text: plural(count, 'categoría', 'categorías'), missing: false } : { text: 'Sin categorías', missing: true };
};

/** Módulos de la persona en el orden del selector de módulos. */
export const modulesOf = (user: ManagedUser) =>
  [...(user.modules ?? [])].sort((a, b) => MODULE_ORDER.indexOf(a.code) - MODULE_ORDER.indexOf(b.code));

export const NO_ACCESS = 'NO_ACCESS';
export const NO_CATEGORIES = 'NO_CATEGORIES';

const matchesFilter = (user: ManagedUser, filter: string) => {
  if (filter === NO_ACCESS) return !user.modules?.length;
  if (filter === NO_CATEGORIES) return Boolean(documentScope(user)?.missing);
  return Boolean(user.modules?.some((module) => module.code === filter));
};

export const filterUsers = (users: ManagedUser[], search: string, filter: string | null) =>
  users.filter((user) => (!filter || matchesFilter(user, filter)) && matchesSearch(search, user.full_name, user.email, accountTypeLabel(user.role)));

export interface UserFilter {
  key: string;
  label: string;
  count: number;
  warn: boolean;
}

/** Filtros con alguien dentro: módulos y lo que falta por asignar. */
export const userFilters = (users: ManagedUser[]): UserFilter[] =>
  [
    ...MODULE_ORDER.map((code) => ({ key: code as string, label: moduleInfo(code).label, warn: false })),
    { key: NO_ACCESS, label: 'Sin acceso a módulos', warn: true },
    { key: NO_CATEGORIES, label: 'Sin categorías', warn: true },
  ]
    .map((filter) => ({ ...filter, count: users.filter((user) => matchesFilter(user, filter.key)).length }))
    .filter((filter) => filter.count > 0);

export const sortUsers = (users: ManagedUser[]) =>
  [...users].sort((a, b) => a.full_name.localeCompare(b.full_name, 'es', { sensitivity: 'base' }));

export const initialsOf = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? '').join('');

export const sameIds = (a: number[], b: number[]) => a.length === b.length && a.every((id) => b.includes(id));
