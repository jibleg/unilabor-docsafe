import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { createRbacRole, getApiErrorMessage, updateRbacRole } from '../../../api/service';
import type { RbacRoleDetail, RbacRoleSummary } from '../../../types/models';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { QualityModal } from '../../quality/ui/QualityModal';
import { Toggle } from '../../Toggle';
import { moduleInfo, suggestRoleCode } from './rolesModel';
import { ADMIN, rGhostButton, rInput, rLabel, rPrimaryButton } from './rolesStyles';

interface Props {
  /** Rol a editar; sin él, alta. */
  role?: RbacRoleSummary;
  moduleOptions: string[];
  onClose: () => void;
  onSaved: (role: RbacRoleDetail) => void;
}

/** Alta y edición de un rol. El código se propone solo; al editar, código y módulo son fijos. */
export const RoleFormModal = ({ role, moduleOptions, onClose, onSaved }: Props) => {
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [moduleCode, setModuleCode] = useState(role?.module_code ?? '');
  const [typedCode, setTypedCode] = useState<string | null>(role?.code ?? null);
  const [isActive, setIsActive] = useState(role?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const code = typedCode ?? (name.trim() ? suggestRoleCode(moduleCode, name) : '');

  const submit = async () => {
    if (!name.trim() || !code.trim()) return notifyError('Escribe el nombre del rol');
    setBusy(true);
    try {
      const saved = role
        ? await updateRbacRole(role.id, { name: name.trim(), description: description.trim() || null, is_active: isActive })
        : await createRbacRole({
            code: code.trim().toUpperCase(),
            name: name.trim(),
            description: description.trim() || undefined,
            module_code: moduleCode || undefined,
            permission_codes: [],
          });
      notifySuccess(role ? 'Rol actualizado' : 'Rol creado. Ahora enciende sus permisos.');
      onSaved(saved);
    } catch (error) {
      notifyError(getApiErrorMessage(error, role ? 'No se pudo actualizar el rol' : 'No se pudo crear el rol'));
      setBusy(false);
    }
  };

  return (
    <QualityModal
      icon={ShieldCheck}
      eyebrow="Roles y permisos"
      title={role ? 'Editar rol' : 'Nuevo rol'}
      accent={ADMIN}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={rGhostButton} onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="button" className={rPrimaryButton} onClick={() => void submit()} disabled={busy}>{role ? 'Guardar' : 'Crear rol'}</button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className={rLabel}>Nombre</span>
          <input autoFocus className={rInput} value={name} onChange={(event) => setName(event.target.value)} placeholder="Desempeño analítico · Aprueba" />
        </label>
        {!role && (
          <label className="block">
            <span className={rLabel}>Módulo</span>
            <select className={`${rInput} h-[42px]`} value={moduleCode} onChange={(event) => setModuleCode(event.target.value)}>
              <option value="">Sin módulo</option>
              {moduleOptions.map((option) => <option key={option} value={option}>{moduleInfo(option).label}</option>)}
            </select>
            <span className="mt-1 block text-xs text-slate-500">El módulo al que da acceso. No se puede cambiar después.</span>
          </label>
        )}
        <label className="block">
          <span className={rLabel}>Descripción</span>
          <textarea className={rInput} rows={2} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Para qué sirve y a quién se le da" />
        </label>
        <label className="block">
          <span className={rLabel}>Código interno</span>
          <input className={`${rInput} font-mono`} value={code} disabled={Boolean(role)} onChange={(event) => setTypedCode(event.target.value.toUpperCase())} />
          <span className="mt-1 block text-xs text-slate-500">{role ? 'No se puede cambiar.' : 'Se propone a partir del nombre; puedes ajustarlo.'}</span>
        </label>
        {role && (
          <div>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-800">
              <Toggle module="ADMIN" checked={isActive} onChange={setIsActive} /> Rol activo
            </label>
            {!isActive && <p className="mt-1.5 text-xs text-amber-800">Quienes lo tienen dejarán de recibir sus permisos mientras esté inactivo.</p>}
          </div>
        )}
      </div>
    </QualityModal>
  );
};
