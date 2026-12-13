
import { useCallback, useEffect, useState } from 'react';
import { Edit3, KeyRound, Plus, RefreshCw, Tags, Trash2, UserPlus } from 'lucide-react';
import {
  createUser,
  deleteUserById,
  fetchCategories,
  fetchUserCategories,
  getApiErrorMessage,
  listUsersPaginated,
  resetUserPassword,
  updateUserById,
  updateUserCategories,
  type CreateUserPayload,
  type UpdateUserPayload,
} from '../api/service';
import type { Category, ManagedUser } from '../types/models';
import { useAuthStore } from '../store/useAuthStore';
import { useHasPermission } from '../utils/permissions';
import { notifyError, notifySuccess, notifyWarning, notifyWarningPersistent } from '../utils/notify';

import { UserFormModal } from '../components/admin/UserFormModal';
import {
  PAGE_SIZE_OPTIONS,
  EMAIL_REGEX,
  EMPTY_FORM,
  getRoleLabel,
  getRoleBadgeClassName,
  normalizeRoleValue,
  confirmAction,
  type RoleValue,
  type UserFormState,
} from './UsersPage.helpers';

export const UsersPage = () => {
  const currentUserId = useAuthStore((state) => state.user?.id ?? '');
  const currentUserEmail = useAuthStore((state) => state.user?.email?.trim().toLowerCase() ?? '');
  // Alta, edición, baja y reseteo exigen ADMIN.USERS.MANAGE. Asignar categorías
  // tiene permiso propio: quien solo tiene ese abre el modal en modo categorías.
  const canManageUsers = useHasPermission('ADMIN.USERS.MANAGE');
  const canAssignCategories = useHasPermission(['ADMIN.USERS.MANAGE', 'ADMIN.USER_CATEGORIES.ASSIGN']);

  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingCategories, setLoadingCategories] = useState(false);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [total, setTotal] = useState(0);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState<UserFormState>(EMPTY_FORM);
  const [creating, setCreating] = useState(false);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [editForm, setEditForm] = useState<UserFormState>(EMPTY_FORM);
  const [savingEdit, setSavingEdit] = useState(false);
  const [loadingUserCategories, setLoadingUserCategories] = useState(false);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const result = await listUsersPaginated({
        page: currentPage,
        limit: pageSize,
        search: debouncedQuery,
      });
      setUsers(result.data);
      setTotal(result.pagination.total);
    } catch (requestError) {
      notifyError(getApiErrorMessage(requestError, 'No se pudo cargar el listado de usuarios'));
    } finally {
      setLoadingUsers(false);
    }
  }, [currentPage, pageSize, debouncedQuery]);

  const loadCategories = useCallback(async () => {
    setLoadingCategories(true);
    try {
      const categoriesData = await fetchCategories();
      setCategories(
        [...categoriesData].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })),
      );
    } catch (requestError) {
      notifyError(getApiErrorMessage(requestError, 'No se pudieron cargar las categorías'));
    } finally {
      setLoadingCategories(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  // Búsqueda con debounce: vuelve a la primera página al cambiar el término.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      setCurrentPage(1);
    }, 350);
    return () => window.clearTimeout(handle);
  }, [query]);

  // Refetch del servidor cuando cambian página, tamaño o búsqueda efectiva.
  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const startRecord = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endRecord = Math.min(currentPage * pageSize, total);

  const updateCreateRole = (role: RoleValue) => {
    setCreateForm((currentForm) => ({
      ...currentForm,
      role,
      categoryIds: currentForm.categoryIds,
    }));
  };

  const updateEditRole = (role: RoleValue) => {
    setEditForm((currentForm) => ({
      ...currentForm,
      role,
      categoryIds: currentForm.categoryIds,
    }));
  };

  const toggleCreateCategory = (categoryId: number) => {
    setCreateForm((currentForm) => {
      const alreadySelected = currentForm.categoryIds.includes(categoryId);
      return {
        ...currentForm,
        categoryIds: alreadySelected
          ? currentForm.categoryIds.filter((id) => id !== categoryId)
          : [...currentForm.categoryIds, categoryId],
      };
    });
  };

  const toggleEditCategory = (categoryId: number) => {
    setEditForm((currentForm) => {
      const alreadySelected = currentForm.categoryIds.includes(categoryId);
      return {
        ...currentForm,
        categoryIds: alreadySelected
          ? currentForm.categoryIds.filter((id) => id !== categoryId)
          : [...currentForm.categoryIds, categoryId],
      };
    });
  };

  const validateForm = (form: UserFormState): boolean => {
    if (!form.full_name.trim()) {
      notifyWarning('El nombre completo es obligatorio');
      return false;
    }

    if (!form.email.trim()) {
      notifyWarning('El correo es obligatorio');
      return false;
    }

    if (!EMAIL_REGEX.test(form.email.trim())) {
      notifyWarning('El correo no tiene un formato válido');
      return false;
    }

    return true;
  };

  const openCreateModal = () => {
    setCreateForm(EMPTY_FORM);
    setIsCreateModalOpen(true);
  };

  const closeCreateModal = () => {
    if (creating) {
      return;
    }
    setIsCreateModalOpen(false);
    setCreateForm(EMPTY_FORM);
  };

  const submitCreateUser = async () => {
    if (!validateForm(createForm)) {
      return;
    }

    const payload: CreateUserPayload = {
      email: createForm.email.trim(),
      full_name: createForm.full_name.trim(),
      role: createForm.role,
      category_ids: createForm.categoryIds,
    };

    setCreating(true);
    try {
      await createUser(payload);
      closeCreateModal();
      await loadUsers();
    } catch (requestError) {
      notifyError(getApiErrorMessage(requestError, 'No se pudo crear el usuario'));
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = async (user: ManagedUser) => {
    const roleValue = normalizeRoleValue(user.role);

    setEditingUser(user);
    setEditForm({
      full_name: user.full_name,
      email: user.email,
      role: roleValue,
      categoryIds: [],
    });
    setIsEditModalOpen(true);

    setLoadingUserCategories(true);
    try {
      const userCategories = await fetchUserCategories(user.id);
      setEditForm((currentForm) => ({
        ...currentForm,
        categoryIds: userCategories.map((category) => category.id),
      }));
    } catch (requestError) {
      notifyError(getApiErrorMessage(requestError, 'No se pudieron cargar las categorías del usuario'));
    } finally {
      setLoadingUserCategories(false);
    }
  };

  const closeEditModal = () => {
    if (savingEdit) {
      return;
    }

    setIsEditModalOpen(false);
    setEditingUser(null);
    setEditForm(EMPTY_FORM);
    setLoadingUserCategories(false);
  };

  const submitEditUser = async () => {
    if (!editingUser) {
      return;
    }

    if (canManageUsers && !validateForm(editForm)) {
      return;
    }

    const payload: UpdateUserPayload = {
      email: editForm.email.trim(),
      full_name: editForm.full_name.trim(),
      role: editForm.role,
    };

    setSavingEdit(true);
    try {
      if (canManageUsers) {
        await updateUserById(editingUser.id, payload);
      }

      await updateUserCategories(editingUser.id, editForm.categoryIds);

      if (!canManageUsers) {
        notifySuccess('Categorías actualizadas');
      }
      closeEditModal();
      await loadUsers();
    } catch (requestError) {
      notifyError(getApiErrorMessage(requestError, 'No se pudo actualizar el usuario'));
    } finally {
      setSavingEdit(false);
    }
  };

  const removeUser = async (user: ManagedUser) => {
    const isCurrentUser =
      (currentUserId.length > 0 && currentUserId === user.id) ||
      (currentUserEmail.length > 0 && currentUserEmail === user.email.trim().toLowerCase());

    if (isCurrentUser) {
      notifyWarning('No puedes eliminar tu propia cuenta desde este módulo');
      return;
    }

    const confirmed = await confirmAction(
      `Se eliminará al usuario "${user.full_name}".`,
      'La cuenta será desactivada y no podrá iniciar sesión.',
      'Eliminar',
    );

    if (!confirmed) {
      return;
    }

    setDeletingId(user.id);
    try {
      await deleteUserById(user.id);
      await loadUsers();
      if (editingUser?.id === user.id) {
        closeEditModal();
      }
    } catch (requestError) {
      notifyError(getApiErrorMessage(requestError, 'No se pudo eliminar el usuario'));
    } finally {
      setDeletingId(null);
    }
  };

  const triggerPasswordReset = async (user: ManagedUser) => {
    const confirmed = await confirmAction(
      `Se reseteará la contraseña de "${user.full_name}".`,
      'Se enviará una clave temporal por correo y el usuario deberá cambiarla al iniciar sesión.',
      'Resetear',
    );

    if (!confirmed) {
      return;
    }

    setResettingId(user.id);
    try {
      const result = await resetUserPassword(user.id);
      if (result.emailSent) {
        notifySuccess('Contraseña temporal enviada por correo. El cambio será obligatorio al iniciar sesión.');
      } else {
        notifyWarningPersistent(
          `No se pudo enviar el correo. Comunica esta contraseña temporal manualmente a "${user.full_name}": ${result.temporaryPassword}`,
        );
      }
      await loadUsers();
    } catch (requestError) {
      notifyError(getApiErrorMessage(requestError, 'No se pudo resetear la contraseña del usuario'));
    } finally {
      setResettingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-brand-700)]">Personal del laboratorio</h1>
          <p className="text-sm text-[var(--unilabor-neutral)]">
            Administra usuarios, roles y reseteo de contraseñas temporales.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canManageUsers && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-xl border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_40%,transparent)] px-4 py-2.5 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-300)_30%,transparent)]"
            >
              <UserPlus size={16} />
              Nuevo usuario
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadUsers()}
            disabled={loadingUsers}
            className="inline-flex items-center gap-2 rounded-xl border border-[rgba(15,23,42,0.12)] bg-white/90 px-4 py-2.5 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw size={16} className={loadingUsers ? 'animate-spin' : ''} />
            Recargar
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/88 p-4 shadow-xl shadow-[rgba(15,23,42,0.08)] backdrop-blur-xl">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por nombre, correo o rol..."
            className="w-full rounded-xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-4 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)] lg:max-w-md"
          />

          <div className="flex items-center gap-2 text-xs text-[var(--unilabor-neutral)]">
            <span>Filas por página</span>
            <select
              value={pageSize}
              onChange={(event) => { setPageSize(Number(event.target.value)); setCurrentPage(1); }}
              className="rounded-lg border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-2.5 py-1.5 text-xs text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
            >
              {PAGE_SIZE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/88 shadow-xl shadow-[rgba(15,23,42,0.08)] backdrop-blur-xl">
        <table className="w-full text-left">
          <thead className="border-b border-[rgba(15,23,42,0.08)] bg-[rgba(241,245,249,0.96)]">
            <tr>
              <th className="px-6 py-4 text-xs font-bold uppercase tracking-wide text-[var(--unilabor-neutral)]">Nombre</th>
              <th className="px-6 py-4 text-xs font-bold uppercase tracking-wide text-[var(--unilabor-neutral)]">Email</th>
              <th className="px-6 py-4 text-xs font-bold uppercase tracking-wide text-[var(--unilabor-neutral)]">Rol</th>
              <th className="px-6 py-4 text-xs font-bold uppercase tracking-wide text-[var(--unilabor-neutral)]">Módulos</th>
              <th className="px-6 py-4 text-xs font-bold uppercase tracking-wide text-[var(--unilabor-neutral)]">Estado</th>
              <th className="px-6 py-4 text-right text-xs font-bold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[rgba(15,23,42,0.08)]">
            {loadingUsers ? (
              <tr>
                <td colSpan={6} className="p-10 text-center text-[var(--unilabor-neutral)]">
                  Cargando usuarios...
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-10 text-center text-[var(--unilabor-neutral)]">
                  No hay usuarios para mostrar.
                </td>
              </tr>
            ) : (
              users.map((user) => {
                const isCurrentUser =
                  (currentUserId.length > 0 && currentUserId === user.id) ||
                  (currentUserEmail.length > 0 &&
                    currentUserEmail === user.email.trim().toLowerCase());
                const isDeleting = deletingId === user.id;
                const isResetting = resettingId === user.id;

                return (
                  <tr key={user.id} className="transition-colors hover:bg-[color-mix(in_srgb,var(--color-brand-200)_22%,transparent)]">
                    <td className="px-6 py-4 text-sm font-semibold text-[var(--color-brand-700)]">
                      <span className="block max-w-[14rem] truncate whitespace-nowrap" title={user.full_name}>
                        {user.full_name}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-[var(--unilabor-ink)]">{user.email}</td>
                    <td className="px-6 py-4">
                      <span
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${getRoleBadgeClassName(
                          user.role,
                        )}`}
                      >
                        {getRoleLabel(user.role)}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-2">
                        {(user.modules ?? []).length > 0 ? (
                          (user.modules ?? []).map((moduleAccess) => (
                            <span
                              key={`${user.id}-${moduleAccess.code}`}
                              className="rounded-full border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_34%,transparent)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--color-brand-700)]"
                            >
                              {moduleAccess.code}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-[var(--unilabor-neutral)]">Sin módulos</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-xs text-[var(--unilabor-ink)]">
                      {user.is_active ? (
                        <span className="rounded-full border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_36%,transparent)] px-2.5 py-1 font-semibold uppercase tracking-wide text-[var(--color-brand-700)]">
                          Activo
                        </span>
                      ) : (
                        <span className="rounded-full border border-[rgba(151,163,172,0.28)] bg-[rgba(151,163,172,0.16)] px-2.5 py-1 font-semibold uppercase tracking-wide text-[var(--color-brand-700)]">
                          Inactivo
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-2">
                        {canAssignCategories && (
                        <button
                          type="button"
                          onClick={() => void openEditModal(user)}
                          disabled={isDeleting || isResetting}
                          className="inline-flex items-center gap-1 rounded-lg border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_36%,transparent)] px-3 py-1.5 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-300)_30%,transparent)] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {canManageUsers ? <Edit3 size={14} /> : <Tags size={14} />}
                          {canManageUsers ? 'Editar' : 'Categorías'}
                        </button>
                        )}

                        {canManageUsers && (
                        <>
                        <button
                          type="button"
                          onClick={() => void triggerPasswordReset(user)}
                          disabled={isCurrentUser || isDeleting || isResetting}
                          className="inline-flex items-center gap-1 rounded-lg border border-[color-mix(in_srgb,var(--color-brand-300)_28%,transparent)] bg-[color-mix(in_srgb,var(--color-brand-200)_34%,transparent)] px-3 py-1.5 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-300)_30%,transparent)] disabled:cursor-not-allowed disabled:opacity-60"
                          title={isCurrentUser ? 'No puedes resetear tu propia clave desde aquí' : ''}
                        >
                          <KeyRound size={14} />
                          {isResetting ? 'Reseteando...' : 'Reset clave'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void removeUser(user)}
                          disabled={isCurrentUser || isDeleting || isResetting}
                          className="inline-flex items-center gap-1 rounded-lg border border-[rgba(151,163,172,0.28)] bg-[rgba(151,163,172,0.16)] px-3 py-1.5 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[rgba(151,163,172,0.24)] disabled:cursor-not-allowed disabled:opacity-60"
                          title={isCurrentUser ? 'No puedes eliminar tu propia cuenta' : ''}
                        >
                          <Trash2 size={14} />
                          {isDeleting ? 'Eliminando...' : 'Eliminar'}
                        </button>
                        </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/88 px-4 py-3 text-sm text-[var(--unilabor-neutral)] shadow-xl shadow-[rgba(15,23,42,0.08)] sm:flex-row sm:items-center sm:justify-between">
        <span>
          Mostrando {startRecord} - {endRecord} de {total}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
            disabled={currentPage <= 1}
            className="rounded-lg border border-[rgba(15,23,42,0.12)] px-3 py-1.5 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Anterior
          </button>
          <span className="text-xs font-semibold text-[var(--color-brand-700)]">
            Página {currentPage} de {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
            disabled={currentPage >= totalPages}
            className="rounded-lg border border-[rgba(15,23,42,0.12)] px-3 py-1.5 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Siguiente
          </button>
        </div>
      </div>

      {isCreateModalOpen && (
        <UserFormModal
          title="Nuevo usuario"
          form={createForm}
          setForm={setCreateForm}
          onUpdateRole={updateCreateRole}
          onToggleCategory={toggleCreateCategory}
          categories={categories}
          loadingCategories={loadingCategories}
          showCredentialsNote
          submitting={creating}
          submitLabel="Guardar usuario"
          submittingLabel="Guardando..."
          submitIcon={<Plus size={14} />}
          onSubmit={() => void submitCreateUser()}
          onClose={closeCreateModal}
        />
      )}

      {isEditModalOpen && editingUser && (
        <UserFormModal
          title={canManageUsers ? 'Editar usuario' : 'Categorías del usuario'}
          categoriesOnly={!canManageUsers}
          form={editForm}
          setForm={setEditForm}
          onUpdateRole={updateEditRole}
          onToggleCategory={toggleEditCategory}
          categories={categories}
          loadingCategories={loadingCategories || loadingUserCategories}
          submitting={savingEdit}
          submitLabel="Guardar cambios"
          submittingLabel="Guardando..."
          submitIcon={<Edit3 size={14} />}
          onSubmit={() => void submitEditUser()}
          onClose={closeEditModal}
        />
      )}
    </div>
  );
};
