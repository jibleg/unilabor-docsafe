import { Pencil, ShieldCheck, Trash2, TriangleAlert, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { deleteRbacRole, getApiErrorMessage, getRbacRole, setRbacRolePermissions } from '../../../api/service';
import type { RbacPermission, RbacRoleDetail, RbacRoleSummary } from '../../../types/models';
import { confirmAction } from '../../../utils/confirm';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { QualitySegmented } from '../../quality/ui/QualitySegmented';
import { diffOf, moduleInfo, plural } from './rolesModel';
import { RolePeoplePanel } from './RolePeoplePanel';
import { RolePermissionsPanel } from './RolePermissionsPanel';
import { ADMIN, rGhostButton } from './rolesStyles';
import { Badge } from './rolesUi';

export type RoleView = 'permissions' | 'people';

interface Props {
  summary: RbacRoleSummary;
  permissions: RbacPermission[];
  view: RoleView;
  onView: (view: RoleView) => void;
  onDirty: (dirty: boolean) => void;
  onEdit: () => void;
  onUpdated: (role: RbacRoleSummary) => void;
  onDeleted: () => void;
}

/** Un rol: qué es, qué puede hacer y quién lo tiene. Montar con `key` por rol. */
export const RoleDetail = ({ summary, permissions, view, onView, onDirty, onEdit, onUpdated, onDeleted }: Props) => {
  const [saved, setSaved] = useState<string[] | null>(null);
  const [draft, setDraft] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const { icon: Icon, color, label } = moduleInfo(summary.module_code);

  useEffect(() => {
    let alive = true;
    getRbacRole(summary.id)
      .then((detail) => {
        if (!alive) return;
        setSaved(detail.permissions);
        setDraft(new Set(detail.permissions));
      })
      .catch((error) => alive && notifyError(getApiErrorMessage(error, 'No se pudo cargar el rol')));
    return () => {
      alive = false;
    };
  }, [summary.id]);

  const change = (next: Set<string>, base = saved ?? []) => {
    setDraft(next);
    const { added, removed } = diffOf(base, next);
    onDirty(added + removed > 0);
  };

  const save = async () => {
    setSaving(true);
    try {
      const updated: RbacRoleDetail = await setRbacRolePermissions(summary.id, [...draft]);
      setSaved(updated.permissions);
      change(new Set(updated.permissions), updated.permissions);
      onUpdated(updated);
      notifySuccess('Permisos guardados');
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron guardar los permisos'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    const effect = summary.user_count ? `Lo perderá${summary.user_count === 1 ? '' : 'n'} ${plural(summary.user_count, 'persona', 'personas')}.` : 'Nadie lo tiene asignado.';
    if (!(await confirmAction('Eliminar rol', `¿Eliminar «${summary.name}»? ${effect} No se puede deshacer.`, 'Eliminar'))) return;
    try {
      await deleteRbacRole(summary.id);
      notifySuccess('Rol eliminado');
      onDeleted();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo eliminar el rol'));
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: color }} title={label} aria-hidden>
            <Icon size={19} />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold leading-tight text-slate-900">{summary.name}</h2>
            {summary.description && <p className="mt-0.5 max-w-2xl text-sm text-slate-600">{summary.description}</p>}
            <p className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="break-all font-mono text-[11px] text-slate-500">{summary.code}</span>
              {summary.is_system && <Badge>Del sistema, no se puede eliminar</Badge>}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" className={rGhostButton} onClick={onEdit}><Pencil size={15} /> Editar</button>
          {!summary.is_system && (
            <button type="button" className={`${rGhostButton} hover:!border-rose-300 hover:!bg-rose-50 hover:!text-rose-800`} onClick={() => void remove()}>
              <Trash2 size={15} /> Eliminar
            </button>
          )}
        </div>
      </header>

      {!summary.is_active && (
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> Rol inactivo: no da permisos a nadie. Se activa en «Editar».
        </p>
      )}

      <div className="flex">
        <QualitySegmented
          accent={ADMIN}
          size="field"
          ariaLabel="Qué ver del rol"
          value={view}
          onChange={onView}
          options={[
            { value: 'permissions', label: `Qué puede hacer${saved ? ` (${draft.size})` : ''}`, icon: ShieldCheck },
            { value: 'people', label: `Quién lo tiene (${summary.user_count})`, icon: Users },
          ]}
        />
      </div>

      {view === 'people' ? (
        <RolePeoplePanel role={summary} onCount={(user_count) => onUpdated({ ...summary, user_count })} />
      ) : !saved ? (
        <p className="py-8 text-center text-sm text-slate-500">Cargando…</p>
      ) : (
        <RolePermissionsPanel role={{ ...summary, permissions: saved }} permissions={permissions} draft={draft} saving={saving} onChange={change} onSave={() => void save()} />
      )}
    </div>
  );
};
