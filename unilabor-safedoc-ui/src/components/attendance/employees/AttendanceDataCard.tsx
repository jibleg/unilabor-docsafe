import { useState } from 'react';
import { Fingerprint, Link2, Loader2, Pencil, ScanFace, ShieldOff } from 'lucide-react';
import { enrollEmployee, getAttendanceEmployee, type AttendanceEmployee, type EnrollMode } from '../../../api/service.api-attendance-employees';
import type { AttendanceBranch } from '../../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { formatDate, formatDateTime } from '../shared/format';
import { AttendanceDataForm } from './AttendanceDataForm';
import { CheckInMethods } from './CheckInMethods';
import { FacePhotoSection } from './FacePhotoSection';
import { offerPunchLink } from './linkPunches';
import { overtimeRuleLabel } from './overtimeRule';
import { ReadinessIcons } from './ReadinessIcons';
import { SYNC_LABEL, syncBadgeClass } from './readiness';
import { WithdrawConsentDrawer } from './WithdrawConsentDrawer';
import { cardClass, iconButtonClass, secondaryButtonClass } from './ui';

interface Props {
  employee: AttendanceEmployee;
  branches: AttendanceBranch[];
  canWrite: boolean;
  canDevices: boolean;
  /** Puede registrar el retiro del consentimiento biométrico. */
  canWithdraw?: boolean;
  onChanged: (employee: AttendanceEmployee) => void;
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">{label}</dt>
    <dd className="mt-0.5 text-sm text-[var(--unilabor-ink)]">{children || '—'}</dd>
  </div>
);

export const AttendanceDataCard = ({ employee, branches, canWrite, canDevices, canWithdraw = false, onChanged }: Props) => {
  const [editing, setEditing] = useState(false);
  const [enrolling, setEnrolling] = useState<EnrollMode | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const withdrawn = employee.biometrics_withdrawn_at;
  const onAnyDevice = employee.device_branches.some((branch) => branch.on_device);
  const synced = employee.device_sync_status === 'synced';

  const handleEnroll = async (mode: EnrollMode) => {
    setEnrolling(mode);
    try {
      await enrollEmployee(employee.id, mode);
      notifySuccess(
        mode === 'fingerprint'
          ? 'Orden enviada: pídele que coloque el dedo en el reloj.'
          : 'Orden enviada: pídele que se ubique frente al reloj.',
      );
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo enviar la orden de captura.'));
    } finally {
      setEnrolling(null);
    }
  };

  const handleLink = async () => {
    if (!(await offerPunchLink(employee))) return;
    await getAttendanceEmployee(employee.id).then(onChanged).catch(() => notifyError('No se pudo actualizar la ficha. Recarga la página.'));
  };

  return (
    <section className={cardClass}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-[var(--color-brand-700)]">Datos de asistencia</h2>
        {canWrite && !editing ? (
          <button type="button" className={iconButtonClass} aria-label="Editar datos de asistencia" onClick={() => setEditing(true)}>
            <Pencil size={15} />
          </button>
        ) : null}
      </div>

      {editing ? (
        <AttendanceDataForm
          employee={employee}
          branches={branches}
          onCancel={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            onChanged(saved);
          }}
        />
      ) : (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-4">
            <Row label="Habilitado">
              <span className={`badge badge-sm ${employee.is_enabled ? 'badge-success' : 'badge-ghost'}`}>{employee.is_enabled ? 'Sí' : 'No'}</span>
            </Row>
            <Row label="Sucursal">{employee.branch_name}</Row>
            <Row label="Número de empleado"><span className="font-mono">{employee.device_employee_number}</span></Row>
            <Row label="Ingreso">{employee.hire_date ? formatDate(employee.hire_date) : null}</Row>
            <Row label="Patrón">
              {employee.employer ? (
                <>
                  <span className="block truncate" title={employee.employer.legal_name}>{employee.employer.legal_name}</span>
                  <span className="text-xs text-[var(--unilabor-neutral)]">Desde {formatDate(employee.employer.start_date)}</span>
                </>
              ) : null}
            </Row>
            <Row label="Horas extra">
              {overtimeRuleLabel(employee.overtime_rule?.rule ?? 'global')}
              {employee.overtime_rule ? <span className="block text-xs text-[var(--unilabor-neutral)]">Desde {formatDate(employee.overtime_rule.start_date)}</span> : null}
            </Row>
            <Row label="CURP">{employee.curp_masked ? <span className="font-mono">{employee.curp_masked}</span> : null}</Row>
            {employee.privacy_notice ? (
              <Row label="Aviso de privacidad">
                {employee.privacy_notice.signed_at ? `Firmado (v${employee.privacy_notice.version})` : <span className="font-semibold text-amber-700">Sin firmar</span>}
                {employee.privacy_notice.signed_at ? <span className="block text-xs text-[var(--unilabor-neutral)]">{formatDateTime(employee.privacy_notice.signed_at)}</span> : null}
              </Row>
            ) : null}
            {employee.terminated_on ? <Row label="Baja">{formatDate(employee.terminated_on)}</Row> : null}
          </dl>
          {employee.unlinked_punches > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <span>{employee.unlinked_punches === 1 ? '1 checada anterior' : `${employee.unlinked_punches} checadas anteriores`} sin vincular</span>
              {canWrite ? (
                <button type="button" className={secondaryButtonClass} onClick={() => void handleLink()}>
                  <Link2 size={15} aria-hidden="true" /> Vincular
                </button>
              ) : null}
            </div>
          ) : null}
          {employee.is_enabled && !withdrawn ? <ReadinessIcons employee={employee} showLabel /> : null}

          {withdrawn ? (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <ShieldOff size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>
                <span className="block font-semibold">Retiró su consentimiento biométrico el {formatDateTime(withdrawn)}</span>
                Sus checadas se registran a mano. Puede volver a autorizarlo con su firma en Mis vacaciones → Mi aviso de privacidad.
              </p>
            </div>
          ) : (
            <>
              <CheckInMethods employee={employee} />
              <FacePhotoSection employee={employee} canWrite={canWrite} onChanged={onChanged} />
            </>
          )}

          <div className="rounded-xl border border-[rgba(15,23,42,0.1)] p-3">
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold text-[var(--unilabor-ink)]">Reloj:</span>
              <span className={`badge badge-sm ${syncBadgeClass(employee.device_sync_status)}`}>{withdrawn ? (onAnyDevice ? 'Por retirar' : 'Retirado') : SYNC_LABEL[employee.device_sync_status]}</span>
              {employee.device_synced_at ? <span className="text-xs text-[var(--unilabor-neutral)]">{formatDateTime(employee.device_synced_at)}</span> : null}
            </p>
            {employee.device_sync_error ? <p className="mt-1 text-xs text-red-700">{employee.device_sync_error}</p> : null}
            {employee.device_branches.length > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Relojes donde se registra">
                {employee.device_branches.map((branch) => (
                  <li
                    key={branch.branch_id}
                    title={branch.sync_error ?? `${branch.is_extra ? 'Adicional' : 'Base'}: ${withdrawn ? (branch.on_device ? 'Por retirar' : 'Retirado') : SYNC_LABEL[branch.sync_status]}`}
                    className={`badge badge-sm gap-1 ${syncBadgeClass(branch.sync_status)}`}
                  >
                    {branch.branch_name}{branch.is_extra ? ' (adicional)' : ''}
                  </li>
                ))}
              </ul>
            ) : null}
            {canDevices && !withdrawn ? (
              <div className="mt-3 space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={secondaryButtonClass} disabled={!synced || enrolling !== null} onClick={() => void handleEnroll('fingerprint')}>
                    {enrolling === 'fingerprint' ? <Loader2 size={15} className="animate-spin" /> : <Fingerprint size={15} aria-hidden="true" />} Capturar huella
                  </button>
                  <button type="button" className={secondaryButtonClass} disabled={!synced || enrolling !== null} onClick={() => void handleEnroll('face')}>
                    {enrolling === 'face' ? <Loader2 size={15} className="animate-spin" /> : <ScanFace size={15} aria-hidden="true" />} Capturar rostro
                  </button>
                </div>
                <p className="text-xs text-[var(--unilabor-neutral)]">
                  {synced
                    ? 'El reloj de la sucursal abrirá la captura; el colaborador debe estar frente a él.'
                    : 'Requiere que el colaborador esté sincronizado con el reloj (con sucursal, número y agente activo).'}
                </p>
              </div>
            ) : null}
          </div>
          {canWithdraw && employee.is_active && !withdrawn ? (
            <button type="button" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--unilabor-neutral)] hover:text-red-700" onClick={() => setWithdrawing(true)}>
              <ShieldOff size={14} aria-hidden="true" /> Retirar consentimiento biométrico
            </button>
          ) : null}
        </div>
      )}
      <WithdrawConsentDrawer
        open={withdrawing}
        employee={employee}
        onClose={() => setWithdrawing(false)}
        onWithdrawn={(saved) => {
          setWithdrawing(false);
          onChanged(saved);
        }}
      />
    </section>
  );
};
