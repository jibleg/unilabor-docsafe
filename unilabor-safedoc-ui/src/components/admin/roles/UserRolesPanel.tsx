import { useEffect, useState } from 'react';
import { getApiErrorMessage, getUserRoleIds, setUserRoleIds } from '../../../api/service';
import type { ManagedUser, RbacRoleSummary } from '../../../types/models';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { Toggle } from '../../Toggle';
import { diffOf, groupByModule, shortRoleNames } from './rolesModel';
import { Badge, ModuleHeading, SaveBar } from './rolesUi';

interface Props {
  user: ManagedUser;
  roles: RbacRoleSummary[];
  onDirty: (dirty: boolean) => void;
  onSaved: () => void;
}

/** Roles de una persona, por módulo. Montar con `key` por persona. */
export const UserRolesPanel = ({ user, roles, onDirty, onSaved }: Props) => {
  const [saved, setSaved] = useState<number[] | null>(null);
  const [draft, setDraft] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    getUserRoleIds(user.id)
      .then((ids) => {
        if (!alive) return;
        setSaved(ids);
        setDraft(new Set(ids));
      })
      .catch((error) => alive && notifyError(getApiErrorMessage(error, 'No se pudieron cargar los roles del usuario')));
    return () => {
      alive = false;
    };
  }, [user.id]);

  const change = (next: Set<number>, base = saved ?? []) => {
    setDraft(next);
    const { added, removed } = diffOf(base, next);
    onDirty(added + removed > 0);
  };
  const toggle = (roleId: number, on: boolean) => {
    const next = new Set(draft);
    if (on) next.add(roleId);
    else next.delete(roleId);
    change(next);
  };

  const save = async () => {
    setSaving(true);
    try {
      const ids = await setUserRoleIds(user.id, [...draft]);
      setSaved(ids);
      change(new Set(ids), ids);
      notifySuccess('Roles guardados');
      onSaved();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron guardar los roles'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <header>
        <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold leading-tight text-slate-900">
          {user.full_name} {!user.is_active && <Badge tone="amber">Cuenta inactiva</Badge>}
        </h2>
        <p className="mt-0.5 text-sm text-slate-600">{user.email}</p>
      </header>
      {!saved ? (
        <p className="py-8 text-center text-sm text-slate-500">Cargando…</p>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {groupByModule(roles).map(([code, list]) => {
            const names = shortRoleNames(list);
            const on = list.filter((role) => draft.has(role.id)).length;
            return (
              <section key={code} className="rounded-2xl border border-slate-200 bg-white p-3">
                <h3 className="mb-1.5 flex items-center justify-between gap-2 px-1">
                  <ModuleHeading code={code} />
                  <span className={`text-xs ${on ? 'font-semibold text-indigo-900' : 'text-slate-500'}`}>{on ? `${on} de ${list.length}` : 'Sin acceso'}</span>
                </h3>
                <ul>
                  {list.map((role) => (
                    <li key={role.id}>
                      <label className={`flex cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 text-sm ${draft.has(role.id) !== saved.includes(role.id) ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}>
                        <Toggle module="ADMIN" checked={draft.has(role.id)} onChange={(next) => toggle(role.id, next)} />
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-2 font-medium text-slate-800">
                            {names.get(role.id)} {!role.is_active && <Badge tone="amber">Inactivo</Badge>}
                          </span>
                          {role.description && <span className="block text-xs text-slate-500">{role.description}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {saved && <SaveBar {...diffOf(saved, draft)} saveLabel="Guardar roles" saving={saving} onSave={() => void save()} onDiscard={() => change(new Set(saved))} />}
    </div>
  );
};
