import { ArrowRight, Tags, TriangleAlert, UserPlus, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createUser, fetchUserCategories, getApiErrorMessage, updateUserById, updateUserCategories } from '../../../api/service';
import type { Category, ManagedUser } from '../../../types/models';
import { notifyError, notifySuccess, notifyWarning } from '../../../utils/notify';
import { matchesSearch } from '../../../utils/search';
import { QualityModal } from '../../quality/ui/QualityModal';
import { QualitySegmented } from '../../quality/ui/QualitySegmented';
import { QualityTabs } from '../../quality/ui/QualityTabs';
import { Toggle } from '../../Toggle';
import { ModuleHeading, SearchField } from '../roles/rolesUi';
import { ADMIN, rGhostButton, rInput, rLabel, rPrimaryButton } from '../roles/rolesStyles';
import { ACCOUNT_TYPES, EMAIL_REGEX, accountTypeLabel, accountTypeOf, modulesOf, sameIds, type AccountType } from './usersModel';

interface Props {
  /** Persona a editar; sin ella, alta. */
  user?: ManagedUser;
  /** null mientras cargan. */
  categories: Category[] | null;
  /** Sin él solo se cambian las categorías. */
  canManage: boolean;
  /** Abre sus roles; sin él no se ofrece. */
  onRoles?: (user: ManagedUser) => void;
  onClose: () => void;
  onSaved: (created?: ManagedUser) => void;
}

const TABS_ID = 'admin-user-form';

/** Alta y edición de una cuenta. Alto fijo: no cambia de tamaño entre pestañas, al cargar ni al buscar. */
export const UserFormModal = ({ user, categories, canManage, onRoles, onClose, onSaved }: Props) => {
  const [tab, setTab] = useState(canManage ? 'data' : 'categories');
  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [type, setType] = useState<AccountType>(accountTypeOf(user?.role ?? 'VIEWER'));
  /** Categorías guardadas; null mientras cargan o si fallaron: entonces no se tocan. */
  const [savedIds, setSavedIds] = useState<number[] | null>(user ? null : []);
  const [failed, setFailed] = useState(false);
  const [ids, setIds] = useState<number[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    fetchUserCategories(userId)
      .then((list) => {
        if (!alive) return;
        const loaded = list.map((category) => category.id);
        setSavedIds(loaded);
        setIds(loaded);
      })
      .catch((error) => {
        if (!alive) return;
        setFailed(true);
        notifyError(getApiErrorMessage(error, 'No se pudieron cargar las categorías del usuario'));
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  const invalid = (message: string, where: string) => {
    setTab(where);
    notifyWarning(message);
  };

  const submit = async () => {
    const name = fullName.trim();
    const mail = email.trim();
    const categoriesChanged = savedIds !== null && !sameIds(savedIds, ids);
    if (canManage) {
      if (!name) return invalid('Escribe el nombre completo', 'data');
      if (!EMAIL_REGEX.test(mail)) return invalid('Escribe un correo válido', 'data');
    }
    if (user && categoriesChanged && type === 'VIEWER' && !ids.length) return invalid('Un visualizador necesita al menos una categoría', 'categories');

    setBusy(true);
    try {
      if (!user) {
        const created = await createUser({ full_name: name, email: mail, role: type, category_ids: ids });
        notifySuccess('Usuario creado');
        onSaved(created);
        return;
      }
      if (canManage) await updateUserById(user.id, { full_name: name, email: mail, role: type });
      if (categoriesChanged) await updateUserCategories(user.id, ids);
      notifySuccess('Cambios guardados');
      onSaved();
    } catch (error) {
      notifyError(getApiErrorMessage(error, user ? 'No se pudo actualizar el usuario' : 'No se pudo crear el usuario'));
      setBusy(false);
    }
  };

  const selectedType = ACCOUNT_TYPES.find((option) => option.value === type)!;
  const modules = user ? modulesOf(user) : [];
  const found = (categories ?? []).filter((category) => matchesSearch(search, category.name));
  const allFound = found.length > 0 && found.every((category) => ids.includes(category.id));
  const setMany = (changed: number[], on: boolean) => setIds((current) => (on ? [...new Set([...current, ...changed])] : current.filter((id) => !changed.includes(id))));

  return (
    <QualityModal
      icon={user ? UserRound : UserPlus}
      eyebrow={user ? user.email : 'Personal'}
      title={user ? user.full_name : 'Nuevo usuario'}
      accent={ADMIN}
      widthClass="max-w-xl"
      heightClass="h-[min(700px,92vh)]"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={rGhostButton} onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="button" className={rPrimaryButton} onClick={() => void submit()} disabled={busy || (!canManage && savedIds === null)}>
            {busy ? 'Guardando…' : user ? 'Guardar cambios' : 'Crear usuario'}
          </button>
        </>
      }
    >
      {canManage && (
        <QualityTabs
          idBase={TABS_ID}
          accent={ADMIN}
          ariaLabel="Datos del usuario"
          active={tab}
          onChange={setTab}
          tabs={[
            { key: 'data', label: 'Datos', icon: <UserRound size={15} /> },
            { key: 'categories', label: ids.length ? `Categorías (${ids.length})` : 'Categorías', icon: <Tags size={15} /> },
          ]}
        />
      )}

      <div id={`${TABS_ID}-panel`} role={canManage ? 'tabpanel' : undefined} aria-labelledby={canManage ? `${TABS_ID}-tab-${tab}` : undefined} className={canManage ? 'pt-3' : ''}>
        {tab === 'data' ? (
          <div className="space-y-4">
            <label className="block">
              <span className={rLabel}>Nombre completo</span>
              <input className={rInput} value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Nombre Apellido" />
            </label>
            <label className="block">
              <span className={rLabel}>Correo</span>
              <input type="email" className={rInput} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="usuario@unilabor.mx" />
              {!user && <span className="mt-1 block text-xs text-slate-500">Aquí recibirá una contraseña temporal, que deberá cambiar al entrar.</span>}
            </label>
            <div>
              <span className={rLabel}>Tipo de cuenta en Calidad</span>
              <div className="flex"><QualitySegmented accent={ADMIN} size="field" ariaLabel="Tipo de cuenta en Calidad" value={type} onChange={setType} options={ACCOUNT_TYPES.map(({ value, label }) => ({ value, label }))} /></div>
              <p className="mt-1.5 text-xs text-slate-600">{selectedType.help}</p>
            </div>
            <div className="border-t border-slate-100 pt-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-600">Módulos a los que entra</span>
                {user && onRoles && (
                  <button type="button" onClick={() => onRoles(user)} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-800 hover:underline">
                    Cambiar roles <ArrowRight size={13} />
                  </button>
                )}
              </div>
              {modules.length ? (
                <ul className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                  {modules.map((access) => (
                    <li key={access.code} className="flex items-center justify-between gap-2">
                      <ModuleHeading code={access.code} />
                      <span className="shrink-0 text-xs text-slate-600">{accountTypeLabel(access.role)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-600">{user ? 'Ninguno: falta darle roles.' : 'Se dan con sus roles, después de crear la cuenta.'}</p>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">{selectedType.help}</p>
            {type === 'VIEWER' && savedIds && !ids.length && (
              <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
                <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> Sin categorías no verá ningún documento de Calidad.
              </p>
            )}
            {failed ? (
              <p className="py-6 text-center text-sm text-slate-600">No se pudieron cargar sus categorías. Cierra y vuelve a abrir para cambiarlas.</p>
            ) : !categories || !savedIds ? (
              <p className="py-6 text-center text-sm text-slate-500">Cargando…</p>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1"><SearchField value={search} onChange={setSearch} placeholder="Buscar categoría" /></div>
                  <button type="button" disabled={!found.length} onClick={() => setMany(found.map((category) => category.id), !allFound)} className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-50 disabled:opacity-40">
                    {allFound ? 'Apagar todas' : 'Encender todas'}
                  </button>
                </div>
                <ul className="grid gap-x-3 sm:grid-cols-2">
                  {found.map((category) => (
                    <li key={category.id}>
                      <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 text-sm text-slate-800 hover:bg-slate-50">
                        <Toggle module="ADMIN" checked={ids.includes(category.id)} onChange={(on) => setMany([category.id], on)} /> {category.name}
                      </label>
                    </li>
                  ))}
                </ul>
                {!found.length && <p className="py-6 text-center text-sm text-slate-500">Ninguna categoría coincide.</p>}
              </>
            )}
          </div>
        )}
      </div>
    </QualityModal>
  );
};
