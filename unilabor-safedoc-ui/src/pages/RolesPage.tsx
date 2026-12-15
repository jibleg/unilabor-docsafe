import { ArrowLeft, MousePointerClick, ShieldCheck, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getApiErrorMessage, listRbacPermissions, listRbacRoles, listUsers } from '../api/service';
import { RoleDetail, type RoleView } from '../components/admin/roles/RoleDetail';
import { RoleFormModal } from '../components/admin/roles/RoleFormModal';
import { RoleList } from '../components/admin/roles/RoleList';
import { UserList } from '../components/admin/roles/UserList';
import { UserRolesPanel } from '../components/admin/roles/UserRolesPanel';
import { groupByModule } from '../components/admin/roles/rolesModel';
import { sortUsers } from '../components/admin/users/usersModel';
import { ADMIN } from '../components/admin/roles/rolesStyles';
import { QualityTabs } from '../components/quality/ui/QualityTabs';
import { qCard } from '../components/quality/ui/qualityStyles';
import type { ManagedUser, RbacPermission, RbacRoleSummary } from '../types/models';
import { confirmAction } from '../utils/confirm';
import { notifyError } from '../utils/notify';

const TABS_ID = 'admin-roles';

const EmptyDetail = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 py-16 text-center text-sm text-slate-500">
    <MousePointerClick size={26} className="text-slate-300" aria-hidden />
    {children}
  </div>
);

/**
 * Roles y permisos: a la izquierda se elige un rol o una persona y a la derecha se
 * ve y se cambia. Lo elegido vive en la URL; en pantallas angostas la lista y el
 * detalle se alternan.
 */
export const RolesPage = () => {
  const [params, setParams] = useSearchParams();
  const [roles, setRoles] = useState<RbacRoleSummary[]>([]);
  const [permissions, setPermissions] = useState<RbacPermission[]>([]);
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<{ role?: RbacRoleSummary } | null>(null);
  const dirty = useRef(false);

  const tab = params.get('tab') === 'users' ? 'users' : 'roles';
  const role = roles.find((r) => String(r.id) === params.get('role')) ?? null;
  const user = users?.find((u) => u.id === params.get('user')) ?? null;
  const view: RoleView = params.get('view') === 'people' ? 'people' : 'permissions';
  const picked = tab === 'roles' ? role : user;

  const loadRoles = useCallback(async () => {
    try {
      const [roleList, permissionList] = await Promise.all([listRbacRoles(), listRbacPermissions()]);
      setRoles(roleList);
      setPermissions(permissionList);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron cargar roles/permisos'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  useEffect(() => {
    if (tab !== 'users' || users) return;
    listUsers()
      .then((list) => setUsers(sortUsers(list)))
      .catch((error) => {
        setUsers([]);
        notifyError(getApiErrorMessage(error, 'No se pudieron cargar los usuarios'));
      });
  }, [tab, users]);

  /** Cambia lo elegido; con cambios sin guardar, pregunta antes de perderlos. */
  const go = async (patch: Record<string, string | null>) => {
    if (dirty.current && !(await confirmAction('Cambios sin guardar', 'Si continúas se pierden los cambios que no has guardado.', 'Descartar cambios'))) return;
    dirty.current = false;
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(patch)) if (value === null) next.delete(key); else next.set(key, value);
      return next;
    }, { replace: true });
  };

  const setDirty = useCallback((value: boolean) => void (dirty.current = value), []);
  const replaceRole = (updated: RbacRoleSummary) => setRoles((list) => list.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));
  const moduleOptions = useMemo(() => groupByModule(permissions).map(([code]) => code).filter((code) => code !== 'GLOBAL'), [permissions]);

  return (
    <div className="space-y-5">
      <header className="flex items-start gap-3.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white" style={{ background: ADMIN.to }} aria-hidden>
          <ShieldCheck size={21} strokeWidth={1.8} />
        </span>
        <div>
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-slate-900">Roles y permisos</h1>
          <p className="mt-0.5 text-sm text-slate-600">Un rol reúne permisos. A cada persona se le dan uno o varios roles.</p>
        </div>
      </header>

      <QualityTabs
        idBase={TABS_ID}
        accent={ADMIN}
        ariaLabel="Administrar por"
        active={tab}
        onChange={(key) => void go({ tab: key === 'users' ? 'users' : null })}
        tabs={[
          { key: 'roles', label: 'Por rol', icon: <ShieldCheck size={15} /> },
          { key: 'users', label: 'Por persona', icon: <Users size={15} /> },
        ]}
      />

      <div id={`${TABS_ID}-panel`} role="tabpanel" aria-labelledby={`${TABS_ID}-tab-${tab}`} className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className={`${qCard} flex-col p-3 lg:sticky lg:top-16 lg:flex lg:max-h-[calc(100vh-9rem)] ${picked ? 'hidden' : 'flex'}`}>
          {tab === 'roles' ? (
            <RoleList roles={roles} loading={loading} selectedId={role?.id ?? null} onSelect={(id) => id !== role?.id && void go({ role: String(id), view: null })} onCreate={() => setForm({})} />
          ) : (
            <UserList users={users} selectedId={user?.id ?? null} onSelect={(id) => id !== user?.id && void go({ user: id })} />
          )}
        </aside>

        <section className={`${qCard} min-w-0 p-4 sm:p-5 ${picked ? '' : 'hidden lg:block'}`}>
          {picked && (
            <button type="button" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-800 lg:hidden" onClick={() => void go(tab === 'roles' ? { role: null, view: null } : { user: null })}>
              <ArrowLeft size={15} /> {tab === 'roles' ? 'Todos los roles' : 'Todas las personas'}
            </button>
          )}
          {tab === 'roles' ? (
            role ? (
              <RoleDetail
                key={role.id}
                summary={role}
                permissions={permissions}
                view={view}
                onView={(next) => setParams((prev) => { const p = new URLSearchParams(prev); if (next === 'people') p.set('view', next); else p.delete('view'); return p; }, { replace: true })}
                onDirty={setDirty}
                onEdit={() => setForm({ role })}
                onUpdated={replaceRole}
                onDeleted={() => {
                  dirty.current = false;
                  setRoles((list) => list.filter((r) => r.id !== role.id));
                  void go({ role: null, view: null });
                }}
              />
            ) : (
              <EmptyDetail>Elige un rol para ver qué puede hacer y quién lo tiene.</EmptyDetail>
            )
          ) : user ? (
            <UserRolesPanel key={user.id} user={user} roles={roles} onDirty={setDirty} onSaved={() => void loadRoles()} />
          ) : (
            <EmptyDetail>Elige una persona para ver y cambiar sus roles.</EmptyDetail>
          )}
        </section>
      </div>

      {form && (
        <RoleFormModal
          role={form.role}
          moduleOptions={moduleOptions}
          onClose={() => setForm(null)}
          onSaved={(saved) => {
            setForm(null);
            if (form.role) return replaceRole(saved);
            setRoles((list) => [...list, saved]);
            void go({ role: String(saved.id), view: null });
          }}
        />
      )}
    </div>
  );
};
