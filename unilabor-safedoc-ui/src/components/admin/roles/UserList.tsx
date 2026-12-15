import { useState } from 'react';
import type { ManagedUser } from '../../../types/models';
import { matchesSearch } from '../../../utils/search';
import { listRowClass } from './rolesStyles';
import { Badge, SearchField } from './rolesUi';

interface Props {
  /** null mientras carga. */
  users: ManagedUser[] | null;
  selectedId: string | null;
  onSelect: (userId: string) => void;
}

/** Personas con cuenta, con buscador. */
export const UserList = ({ users, selectedId, onSelect }: Props) => {
  const [search, setSearch] = useState('');
  const found = (users ?? []).filter((user) => matchesSearch(search, user.full_name, user.email));
  return (
    <div className="flex min-h-0 flex-col gap-3">
      <SearchField value={search} onChange={setSearch} placeholder="Buscar persona" />
      <nav aria-label="Personas" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
        <ul className="space-y-0.5">
          {found.map((user) => (
            <li key={user.id}>
              <button type="button" className={listRowClass(user.id === selectedId)} aria-current={user.id === selectedId || undefined} onClick={() => onSelect(user.id)}>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-800">{user.full_name}</span>
                  <span className="block truncate text-xs text-slate-500">{user.email}</span>
                </span>
                {!user.is_active && <Badge tone="amber">Inactiva</Badge>}
              </button>
            </li>
          ))}
        </ul>
        {!found.length && <p className="px-3 py-6 text-center text-sm text-slate-500">{users ? 'Ninguna persona coincide.' : 'Cargando…'}</p>}
      </nav>
    </div>
  );
};
