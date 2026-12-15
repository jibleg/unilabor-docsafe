import { ChevronLeft, ChevronRight } from 'lucide-react';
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

const PAGE_SIZE = 10;
const pagerButton =
  'flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40';

/** Personas con cuenta, con buscador y de 10 en 10. */
export const UserList = ({ users, selectedId, onSelect }: Props) => {
  const [search, setSearch] = useState('');
  const found = (users ?? []).filter((user) => matchesSearch(search, user.full_name, user.email));
  // Sin haber pasado de página, se abre en la de la persona elegida.
  const [chosenPage, setPage] = useState<number | null>(null);
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const selectedIndex = found.findIndex((user) => user.id === selectedId);
  const page = Math.min(chosenPage ?? Math.floor(Math.max(0, selectedIndex) / PAGE_SIZE), pages - 1);
  const start = page * PAGE_SIZE;
  const visible = found.slice(start, start + PAGE_SIZE);

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <SearchField value={search} onChange={(value) => { setSearch(value); setPage(0); }} placeholder="Buscar persona" />
      {found.length > PAGE_SIZE && (
        <div className="flex shrink-0 items-center justify-between gap-2 pl-1 text-xs text-slate-600">
          <span className="tabular-nums" aria-live="polite">{start + 1}–{start + visible.length} de {found.length}</span>
          <span className="flex gap-1.5">
            <button type="button" className={pagerButton} onClick={() => setPage(page - 1)} disabled={page === 0} aria-label="Página anterior" title="Anterior"><ChevronLeft size={15} /></button>
            <button type="button" className={pagerButton} onClick={() => setPage(page + 1)} disabled={page >= pages - 1} aria-label="Página siguiente" title="Siguiente"><ChevronRight size={15} /></button>
          </span>
        </div>
      )}
      <nav aria-label="Personas" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
        <ul className="space-y-0.5">
          {visible.map((user) => (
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
