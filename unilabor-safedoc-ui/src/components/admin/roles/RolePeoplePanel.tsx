import { useEffect, useState } from 'react';
import { getApiErrorMessage, getRoleUserIds, listUsers, setRoleUsers } from '../../../api/service';
import type { ManagedUser, RbacRoleSummary } from '../../../types/models';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { matchesSearch } from '../../../utils/search';
import { Toggle } from '../../Toggle';
import { Badge, SearchField } from './rolesUi';

interface Props {
  role: RbacRoleSummary;
  onCount: (count: number) => void;
}

/** Quién tiene el rol. Cada cambio se guarda al momento. */
export const RolePeoplePanel = ({ role, onCount }: Props) => {
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [assigned, setAssigned] = useState<Set<string>>(new Set());
  /** Quiénes lo tenían al abrir: los renglones no saltan de sección al cambiarlos. */
  const [initial, setInitial] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([listUsers(), getRoleUserIds(role.id)])
      .then(([list, ids]) => {
        if (!alive) return;
        setUsers([...list].sort((a, b) => a.full_name.localeCompare(b.full_name, 'es')));
        setAssigned(new Set(ids));
        setInitial(new Set(ids));
      })
      .catch((error) => {
        if (!alive) return;
        setUsers([]);
        notifyError(getApiErrorMessage(error, 'No se pudieron cargar los usuarios'));
      });
    return () => {
      alive = false;
    };
  }, [role.id]);

  const toggle = async (user: ManagedUser, on: boolean) => {
    if (savingId) return;
    const next = new Set(assigned);
    if (on) next.add(user.id);
    else next.delete(user.id);
    setSavingId(user.id);
    setAssigned(next);
    try {
      const confirmed = await setRoleUsers(role.id, [...next]);
      setAssigned(new Set(confirmed));
      onCount(confirmed.length);
      notifySuccess(on ? `${user.full_name} ya tiene el rol` : `Se quitó el rol a ${user.full_name}`);
    } catch (error) {
      setAssigned(assigned);
      notifyError(getApiErrorMessage(error, 'No se pudo actualizar la asignación'));
    } finally {
      setSavingId(null);
    }
  };

  if (!users) return <p className="py-8 text-center text-sm text-slate-500">Cargando…</p>;
  const found = users.filter((u) => matchesSearch(search, u.full_name, u.email));
  const sections = [
    { title: 'Tienen este rol', list: found.filter((u) => initial.has(u.id)), empty: search ? null : 'Nadie tiene este rol todavía. Enciéndelo a quien lo necesite.' },
    { title: 'Las demás personas', list: found.filter((u) => !initial.has(u.id)), empty: null },
  ];

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <SearchField value={search} onChange={setSearch} placeholder="Buscar persona por nombre o correo" />
        <p className="text-xs text-slate-500">Cada cambio se guarda al momento.</p>
      </div>
      {sections.map(({ title, list, empty }) =>
        list.length || empty ? (
          <section key={title}>
            <h3 className="mb-1.5 text-xs font-semibold text-slate-600">{title}</h3>
            {list.length ? (
              <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                {list.map((user) => (
                  <li key={user.id}>
                    <label className="flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50">
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-slate-800">{user.full_name}</span>
                          {!user.is_active && <Badge tone="amber">Cuenta inactiva</Badge>}
                        </span>
                        <span className="block truncate text-xs text-slate-500">{user.email}</span>
                      </span>
                      <Toggle module="ADMIN" checked={assigned.has(user.id)} disabled={savingId !== null} onChange={(on) => void toggle(user, on)} />
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-5 text-sm text-slate-500">{empty}</p>
            )}
          </section>
        ) : null,
      )}
      {!found.length && <p className="py-6 text-center text-sm text-slate-500">Ninguna persona coincide.</p>}
    </div>
  );
};
