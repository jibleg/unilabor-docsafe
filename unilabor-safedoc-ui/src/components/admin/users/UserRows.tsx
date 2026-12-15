import { KeyRound, Pencil, ShieldCheck, Tags, UserX } from 'lucide-react';
import type { ManagedUser } from '../../../types/models';
import { ActionsMenu, type ActionMenuItem } from '../../ActionsMenu';
import { moduleInfo } from '../roles/rolesModel';
import { Badge } from '../roles/rolesUi';
import { accountTypeLabel, documentScope, initialsOf, modulesOf } from './usersModel';

interface Props {
  users: ManagedUser[];
  isSelf: (user: ManagedUser) => boolean;
  busyId: string | null;
  canManage: boolean;
  canAssignCategories: boolean;
  canManageRoles: boolean;
  onEdit: (user: ManagedUser) => void;
  onRoles: (user: ManagedUser) => void;
  onReset: (user: ManagedUser) => void;
  onDeactivate: (user: ManagedUser) => void;
}

const COLUMNS = 'md:grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1fr)] md:items-center md:gap-4';

const ModuleIcons = ({ user }: { user: ManagedUser }) => {
  const modules = modulesOf(user);
  if (!modules.length) return <Badge tone="amber">Sin acceso a módulos</Badge>;
  return (
    <span className="flex flex-wrap gap-1">
      {modules.map((access) => {
        const { icon: Icon, label, color } = moduleInfo(access.code);
        const title = `${label}: ${accountTypeLabel(access.role)}`;
        return (
          <span key={access.code} role="img" aria-label={title} title={title} className="flex h-7 w-7 items-center justify-center rounded-lg text-white" style={{ background: color }}>
            <Icon size={14} />
          </span>
        );
      })}
    </span>
  );
};

/** Una persona por renglón: pulsarla abre su ficha; lo demás va en el menú. */
export const UserRows = ({ users, isSelf, busyId, canManage, canAssignCategories, canManageRoles, onEdit, onRoles, onReset, onDeactivate }: Props) => {
  const canOpen = canManage || canAssignCategories;

  const actionsFor = (user: ManagedUser): ActionMenuItem[] => [
    ...(canOpen ? [{ key: 'edit', label: canManage ? 'Editar' : 'Categorías', icon: canManage ? <Pencil size={14} /> : <Tags size={14} />, onClick: () => onEdit(user) }] : []),
    ...(canManageRoles ? [{ key: 'roles', label: 'Roles y permisos', icon: <ShieldCheck size={14} />, onClick: () => onRoles(user) }] : []),
    ...(canManage && !isSelf(user)
      ? [
          { key: 'reset', label: 'Nueva contraseña', icon: <KeyRound size={14} />, onClick: () => onReset(user) },
          { key: 'off', label: 'Desactivar cuenta', icon: <UserX size={14} />, danger: true, onClick: () => onDeactivate(user) },
        ]
      : []),
  ];

  return (
    <div>
      <div className={`hidden border-b border-slate-200 px-4 py-2.5 pr-16 text-xs font-semibold text-slate-600 ${COLUMNS}`} aria-hidden>
        <span>Persona</span>
        <span>Módulos</span>
        <span>Documentos de Calidad</span>
      </div>
      <ul className="divide-y divide-slate-100">
        {users.map((user) => {
          const scope = documentScope(user);
          const actions = actionsFor(user);
          const content = (
            <>
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-900" aria-hidden>{initialsOf(user.full_name)}</span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900" title={user.full_name}>{user.full_name}</span>
                    {isSelf(user) && <Badge>Tú</Badge>}
                  </span>
                  <span className="block truncate text-xs text-slate-500" title={user.email}>{user.email}</span>
                </span>
              </span>
              <span className="mt-2 block pl-12 md:mt-0 md:pl-0"><ModuleIcons user={user} /></span>
              <span className="mt-1.5 flex flex-wrap items-center gap-x-2 pl-12 text-sm md:mt-0 md:block md:pl-0">
                {scope?.missing ? <Badge tone="amber">{scope.text}</Badge> : <span className="text-slate-800">{scope?.text ?? 'No entra a Calidad'}</span>}
                <span className="block text-xs text-slate-500">{accountTypeLabel(user.role)}</span>
              </span>
            </>
          );
          return (
            <li key={user.id} className={`flex items-center gap-2 pr-3 transition ${busyId === user.id ? 'opacity-50' : ''} ${canOpen ? 'hover:bg-slate-50' : ''}`}>
              {canOpen ? (
                <button type="button" disabled={busyId !== null} onClick={() => onEdit(user)} className={`block min-w-0 flex-1 px-4 py-3 text-left ${COLUMNS}`}>{content}</button>
              ) : (
                <div className={`min-w-0 flex-1 px-4 py-3 ${COLUMNS}`}>{content}</div>
              )}
              <span className="w-8 shrink-0">{actions.length > 0 && busyId !== user.id && <ActionsMenu items={actions} />}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
