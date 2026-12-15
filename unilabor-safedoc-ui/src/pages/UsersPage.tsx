import { TriangleAlert, UserPlus, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { deleteUserById, fetchCategories, getApiErrorMessage, listUsers, resetUserPassword } from '../api/service';
import { Pagination } from '../components/Pagination';
import { moduleInfo } from '../components/admin/roles/rolesModel';
import { SearchField } from '../components/admin/roles/rolesUi';
import { ADMIN, rPrimaryButton } from '../components/admin/roles/rolesStyles';
import { UserFormModal } from '../components/admin/users/UserFormModal';
import { UserRows } from '../components/admin/users/UserRows';
import { filterUsers, sortUsers, userFilters } from '../components/admin/users/usersModel';
import { QualitySegmented } from '../components/quality/ui/QualitySegmented';
import { qCard } from '../components/quality/ui/qualityStyles';
import { useAuthStore } from '../store/useAuthStore';
import type { Category, ManagedUser } from '../types/models';
import { confirmAction } from '../utils/confirm';
import { notifyError, notifySuccess, notifyWarningPersistent } from '../utils/notify';
import { useHasPermission } from '../utils/permissions';

const PAGE_SIZES = [30, 50, 70];
const ALL = 'ALL';
/** Nombres cortos para que el grupo de filtros quepa en un renglón. */
const SHORT_LABELS: Record<string, string> = { RH: 'RH', ANALYTICAL: 'Analítico' };

/** Cuentas de SafeDoc: quién entra, a qué módulos y qué documentos de Calidad ve. */
export const UsersPage = () => {
  const navigate = useNavigate();
  const current = useAuthStore((state) => state.user);
  // Alta, edición, baja y contraseña exigen ADMIN.USERS.MANAGE. Asignar categorías
  // tiene permiso propio: quien solo tiene ese abre la ficha en modo categorías.
  const canManage = useHasPermission('ADMIN.USERS.MANAGE');
  const canAssignCategories = useHasPermission(['ADMIN.USERS.MANAGE', 'ADMIN.USER_CATEGORIES.ASSIGN']);
  const canManageRoles = useHasPermission('ADMIN.ROLES.MANAGE');

  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]!);
  const [form, setForm] = useState<{ user?: ManagedUser } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    try {
      setUsers(sortUsers(await listUsers()));
    } catch (error) {
      setUsers((list) => list ?? []);
      notifyError(getApiErrorMessage(error, 'No se pudo cargar el listado de usuarios'));
    }
  }, []);

  useEffect(() => {
    void loadUsers();
    fetchCategories()
      .then((list) => setCategories([...list].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }))))
      .catch((error) => {
        setCategories([]);
        notifyError(getApiErrorMessage(error, 'No se pudieron cargar las categorías'));
      });
  }, [loadUsers]);

  const filters = useMemo(() => userFilters(users ?? []), [users]);
  // Si al guardar nadie queda en el filtro elegido, su botón desaparece: se vuelve a mostrar a todos.
  const activeFilter = filters.some((option) => option.key === filter) ? filter : null;
  const found = filterUsers(users ?? [], search, activeFilter);
  const totalPages = Math.max(1, Math.ceil(found.length / pageSize));
  const shownPage = Math.min(page, totalPages);
  const visible = found.slice((shownPage - 1) * pageSize, shownPage * pageSize);

  const isSelf = (user: ManagedUser) => user.id === current?.id || user.email.trim().toLowerCase() === current?.email?.trim().toLowerCase();
  const openRoles = (user: ManagedUser) => navigate(`/admin/roles?tab=users&user=${encodeURIComponent(user.id)}`);

  const saved = async (created?: ManagedUser) => {
    setForm(null);
    void loadUsers();
    if (!created?.id || created.modules?.length || !canManageRoles) return;
    if (await confirmAction('Falta darle acceso', `La cuenta de ${created.full_name} todavía no entra a ningún módulo. ¿Le asignas sus roles ahora?`, 'Asignar roles', 'primary')) openRoles(created);
  };

  const run = async (user: ManagedUser, action: () => Promise<void>, failure: string) => {
    setBusyId(user.id);
    try {
      await action();
      await loadUsers();
    } catch (error) {
      notifyError(getApiErrorMessage(error, failure));
    } finally {
      setBusyId(null);
    }
  };

  const deactivate = async (user: ManagedUser) => {
    if (!(await confirmAction('Desactivar cuenta', `${user.full_name} ya no podrá entrar a SafeDoc. Sus registros y firmas se conservan. Desde esta pantalla no se puede volver a activar.`, 'Desactivar'))) return;
    await run(user, async () => {
      await deleteUserById(user.id);
      notifySuccess(`Se desactivó la cuenta de ${user.full_name}`);
    }, 'No se pudo desactivar la cuenta');
  };

  const resetPassword = async (user: ManagedUser) => {
    if (!(await confirmAction('Nueva contraseña', `${user.full_name} recibirá por correo una contraseña temporal y deberá cambiarla al entrar. La actual dejará de servir.`, 'Enviar contraseña', 'primary'))) return;
    await run(user, async () => {
      const result = await resetUserPassword(user.id);
      if (result.emailSent) notifySuccess(`Se envió la contraseña temporal a ${user.email}`);
      else notifyWarningPersistent(`No se pudo enviar el correo. Entrega esta contraseña temporal a ${user.full_name}: ${result.temporaryPassword}`);
    }, 'No se pudo cambiar la contraseña');
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white" style={{ background: ADMIN.to }} aria-hidden>
            <Users size={21} strokeWidth={1.8} />
          </span>
          <div>
            <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-slate-900">Personal</h1>
            <p className="mt-0.5 text-sm text-slate-600">Quién entra a SafeDoc, a qué módulos y qué documentos de Calidad ve.</p>
          </div>
        </div>
        {canManage && (
          <button type="button" className={rPrimaryButton} onClick={() => setForm({})}>
            <UserPlus size={16} /> Nuevo usuario
          </button>
        )}
      </header>

      <section className={`${qCard} overflow-hidden`}>
        <div className="space-y-3 border-b border-slate-200 p-4">
          <div className="max-w-md">
            <SearchField value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Buscar por nombre o correo" />
          </div>
          {users && users.length > 0 && (
            // En pantallas angostas el grupo se desliza de lado.
            <div className="max-w-full overflow-x-auto pb-1">
              <div className="w-max">
                <QualitySegmented
                  accent={ADMIN}
                  ariaLabel="Filtrar personas"
                  value={activeFilter ?? ALL}
                  onChange={(key) => { setFilter(key === ALL ? null : key); setPage(1); }}
                  options={[
                    { value: ALL, label: `Todos ${users.length}`, icon: Users },
                    ...filters.map(({ key, label, count, warn }) => ({ value: key, label: `${SHORT_LABELS[key] ?? label} ${count}`, title: label, icon: warn ? TriangleAlert : moduleInfo(key).icon })),
                  ]}
                />
              </div>
            </div>
          )}
        </div>

        {visible.length > 0 ? (
          <UserRows
            users={visible}
            isSelf={isSelf}
            busyId={busyId}
            canManage={canManage}
            canAssignCategories={canAssignCategories}
            canManageRoles={canManageRoles}
            onEdit={(user) => setForm({ user })}
            onRoles={openRoles}
            onReset={(user) => void resetPassword(user)}
            onDeactivate={(user) => void deactivate(user)}
          />
        ) : (
          <p className="px-4 py-14 text-center text-sm text-slate-500">{users ? 'Ninguna persona coincide.' : 'Cargando…'}</p>
        )}
        {found.length > PAGE_SIZES[0]! && (
          <div className="border-t border-slate-200">
            <Pagination page={shownPage} totalPages={totalPages} total={found.length} pageSize={pageSize} onPageChange={setPage} pageSizeOptions={PAGE_SIZES} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
          </div>
        )}
      </section>

      {form && (
        <UserFormModal
          user={form.user}
          categories={categories}
          canManage={canManage}
          onRoles={canManageRoles ? openRoles : undefined}
          onClose={() => setForm(null)}
          onSaved={(created) => void saved(created)}
        />
      )}
    </div>
  );
};
