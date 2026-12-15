import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { RbacRoleSummary } from '../../../types/models';
import { matchesSearch } from '../../../utils/search';
import { groupByModule, moduleInfo, plural, shortRoleNames } from './rolesModel';
import { listRowClass, rPrimaryButton } from './rolesStyles';
import { Badge, ModuleHeading, SearchField } from './rolesUi';

interface Props {
  roles: RbacRoleSummary[];
  loading: boolean;
  selectedId: number | null;
  onSelect: (roleId: number) => void;
  onCreate: () => void;
}

/** Roles agrupados por módulo, con buscador. */
export const RoleList = ({ roles, loading, selectedId, onSelect, onCreate }: Props) => {
  const [search, setSearch] = useState('');
  const groups = groupByModule(roles)
    .map(([code, list]) => ({ code, names: shortRoleNames(list), list: list.filter((r) => matchesSearch(search, r.name, r.code, r.description, moduleInfo(code).label)) }))
    .filter((group) => group.list.length > 0);

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <button type="button" className={`${rPrimaryButton} w-full`} onClick={onCreate}>
        <Plus size={16} /> Nuevo rol
      </button>
      <SearchField value={search} onChange={setSearch} placeholder="Buscar rol" />
      <nav aria-label="Roles" className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1">
        {groups.map(({ code, names, list }) => (
          <section key={code}>
            <h3 className="mb-1 px-2"><ModuleHeading code={code} /></h3>
            <ul className="space-y-0.5">
              {list.map((role) => (
                <li key={role.id}>
                  <button type="button" className={listRowClass(role.id === selectedId)} aria-current={role.id === selectedId || undefined} title={role.description ?? undefined} onClick={() => onSelect(role.id)}>
                    <span className="min-w-0 truncate text-sm font-medium text-slate-800">{names.get(role.id)}</span>
                    {role.is_active ? (
                      <span className={`shrink-0 text-xs tabular-nums ${role.user_count ? 'text-slate-500' : 'text-slate-400'}`}>{plural(role.user_count, 'persona', 'personas')}</span>
                    ) : (
                      <Badge tone="amber">Inactivo</Badge>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!groups.length && <p className="px-3 py-6 text-center text-sm text-slate-500">{loading ? 'Cargando…' : 'Ningún rol coincide.'}</p>}
      </nav>
    </div>
  );
};
