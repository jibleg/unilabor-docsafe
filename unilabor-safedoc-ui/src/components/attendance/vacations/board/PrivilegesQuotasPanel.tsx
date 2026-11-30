import { useCallback, useEffect, useState } from 'react';
import { Save, ShieldPlus, ShieldX } from 'lucide-react';
import { grantPrivilege, listPositionQuotas, listPrivileges, revokePrivilege, savePositionQuota } from '../../../../api/service.api-vacations';
import type { AttendanceBranch } from '../../../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { SearchableSelect } from '../../../SearchableSelect';
import type { PositionQuota, Privilege } from '../../../../types/vacations';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { EmployeePicker, type PickedEmployee } from '../../employees/EmployeePicker';
import { cardClass, iconButtonClass, inputClass, labelClass, secondaryButtonClass } from '../../employees/ui';
import { ReasonModal } from '../ReasonModal';
import { fmtDate } from '../vacationFormat';

interface PanelProps {
  branches: AttendanceBranch[];
  positions: Array<{ value: string; label: string }>;
  canManage: boolean;
  onChanged: () => void;
}

/** Privilegios individuales de anticipacion corta y cupo de ausencias simultaneas por puesto y sucursal. */
export const PrivilegesQuotasPanel = ({ branches, positions, canManage, onChanged }: PanelProps) => {
  const [privileges, setPrivileges] = useState<Privilege[]>([]);
  const [quotas, setQuotas] = useState<PositionQuota[]>([]);
  const [granting, setGranting] = useState<PickedEmployee | null>(null);
  const [picked, setPicked] = useState<PickedEmployee | null>(null);
  const [revoking, setRevoking] = useState<Privilege | null>(null);
  const [quota, setQuota] = useState({ position_key: '', branch_id: '', max: '1' });

  const load = useCallback(() => {
    void Promise.all([listPrivileges(), listPositionQuotas()])
      .then(([privilegeList, quotaList]) => {
        setPrivileges(privilegeList);
        setQuotas(quotaList);
      })
      .catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo cargar la configuración.')));
  }, []);
  useEffect(load, [load]);

  const saveQuota = async () => {
    try {
      await savePositionQuota({ position_key: quota.position_key, branch_id: quota.branch_id ? Number(quota.branch_id) : undefined, max_simultaneous: Number(quota.max) });
      notifySuccess('Cupo guardado.');
      load();
      onChanged();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo guardar el cupo.'));
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={cardClass}>
        <h2 className="text-sm font-bold text-[var(--color-brand-700)]">Privilegio de anticipación corta</h2>
        <p className="mb-2 text-[11px] text-[var(--unilabor-neutral)]">Solicitan con 1 día de anticipación y pueden agregar, quitar o mover días aprobados, siempre con autorización de RH.</p>
        {canManage ? (
          <div className="mb-2 flex items-end gap-2">
            <div className="flex-1">
              <EmployeePicker value={picked} onChange={(employee) => setPicked(employee)} onlyEnabled={false} placeholder="Buscar colaborador…" />
            </div>
            <button type="button" className={iconButtonClass} title="Otorgar privilegio" disabled={!picked} onClick={() => setGranting(picked)}>
              <ShieldPlus size={15} aria-hidden="true" />
            </button>
          </div>
        ) : null}
        <ul className="space-y-1 text-xs">
          {privileges.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-[rgba(191,212,230,0.15)]">
              <span>
                <b>{row.employee_name}</b> · {row.reason}
                <span className="block text-[10px] text-[var(--unilabor-neutral)]">
                  Otorgó {row.granted_by_name ?? 'RH'} el {fmtDate(row.granted_at)}{row.valid_until ? ` · vigente hasta ${fmtDate(row.valid_until)}` : ''}
                </span>
              </span>
              {canManage ? (
                <button type="button" className={iconButtonClass} title="Retirar privilegio" onClick={() => setRevoking(row)}>
                  <ShieldX size={13} aria-hidden="true" />
                </button>
              ) : null}
            </li>
          ))}
          {privileges.length === 0 ? <li className="text-[var(--unilabor-neutral)]">Nadie tiene el privilegio.</li> : null}
        </ul>
      </div>
      <div className={cardClass}>
        <h2 className="text-sm font-bold text-[var(--color-brand-700)]">Cupo por puesto</h2>
        <p className="mb-2 text-[11px] text-[var(--unilabor-neutral)]">Personas del mismo puesto que pueden estar de vacaciones a la vez en una sucursal. Sin regla, aplica el cupo general de Parámetros (1). RH puede autorizar más.</p>
        {canManage ? (
          <div className="mb-2 grid grid-cols-[1fr_140px_70px_auto] items-end gap-2">
            <div>
              <span className={labelClass}>Puesto</span>
              <SearchableSelect value={quota.position_key} options={positions} onChange={(value) => setQuota({ ...quota, position_key: value })} placeholder="Puesto" clearable={false} />
            </div>
            <div>
              <span className={labelClass}>Sucursal</span>
              <select className={inputClass} value={quota.branch_id} onChange={(event) => setQuota({ ...quota, branch_id: event.target.value })}>
                <option value="">Todas</option>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            </div>
            <div>
              <span className={labelClass}>Cupo</span>
              <input type="number" min={1} max={50} className={inputClass} value={quota.max} onChange={(event) => setQuota({ ...quota, max: event.target.value })} />
            </div>
            <button type="button" className={secondaryButtonClass} disabled={!quota.position_key} onClick={() => void saveQuota()} title="Guardar cupo">
              <Save size={15} aria-hidden="true" />
            </button>
          </div>
        ) : null}
        <ul className="space-y-1 text-xs">
          {quotas.map((row) => (
            <li key={row.id} className="rounded-lg px-2 py-1">
              <b>{row.position_key}</b> · {row.branch_name ?? 'todas las sucursales'} · {row.max_simultaneous} a la vez
            </li>
          ))}
          {quotas.length === 0 ? <li className="text-[var(--unilabor-neutral)]">Sin reglas: aplica el cupo general.</li> : null}
        </ul>
      </div>
      {granting ? (
        <ReasonModal
          title={`Otorgar privilegio a ${granting.full_name}`}
          confirmLabel="Otorgar"
          onClose={() => setGranting(null)}
          onConfirm={async (reason) => {
            try {
              await grantPrivilege({ employee_id: granting.id, reason });
              notifySuccess('Privilegio otorgado.');
              setPicked(null);
              load();
              onChanged();
              return null;
            } catch (err) {
              return getApiErrorMessage(err, 'No se pudo otorgar.');
            }
          }}
        />
      ) : null}
      {revoking ? (
        <ReasonModal
          title={`Retirar privilegio a ${revoking.employee_name}`}
          confirmLabel="Retirar"
          onClose={() => setRevoking(null)}
          onConfirm={async (reason) => {
            try {
              await revokePrivilege(revoking.id, reason);
              notifySuccess('Privilegio retirado.');
              load();
              onChanged();
              return null;
            } catch (err) {
              return getApiErrorMessage(err, 'No se pudo retirar.');
            }
          }}
        />
      ) : null}
    </div>
  );
};
