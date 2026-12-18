import { useState, type FormEvent } from 'react';
import { Loader2, ShieldOff } from 'lucide-react';
import type { AttendanceEmployee } from '../../../api/service.api-attendance-employees';
import { withdrawBiometricConsent } from '../../../api/service.api-attendance-privacy';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { DrawerShell } from '../schedule/DrawerShell';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from './ui';

interface Props {
  open: boolean;
  employee: AttendanceEmployee;
  onClose: () => void;
  onWithdrawn: (employee: AttendanceEmployee) => void;
}

const WithdrawForm = ({ employee, onClose, onWithdrawn, saving, setSaving }: Omit<Props, 'open'> & { saving: boolean; setSaving: (value: boolean) => void }) => {
  const [reason, setReason] = useState('');
  const valid = reason.trim().length >= 5;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setSaving(true);
    try {
      const saved = await withdrawBiometricConsent(employee.id, reason.trim());
      notifySuccess('Retiro registrado.');
      onWithdrawn(saved);
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo registrar el retiro.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <div className="rounded-2xl bg-rose-50 p-3 text-sm text-rose-900">
        <p className="font-semibold">No se puede deshacer.</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>Se elimina su fotografía de rostro de SafeDoc.</li>
          <li>Se da de baja del reloj con su rostro y huella, y ya no podrá checar ahí.</li>
          <li>Sigue habilitado: registra sus entradas y salidas a mano en Checadas.</li>
          <li>Sus checadas anteriores se conservan, con las fotos que tomó el reloj.</li>
        </ul>
      </div>
      <label className="block">
        <span className={labelClass}>Motivo</span>
        <textarea
          className={inputClass}
          rows={3}
          maxLength={500}
          placeholder="Ejemplo: solicitud por escrito del 5 de enero de 2027"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="submit" className={primaryButtonClass} disabled={saving || !valid}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <ShieldOff size={16} aria-hidden="true" />} Registrar retiro
        </button>
      </div>
    </form>
  );
};

/** RH registra que el colaborador retiró su consentimiento para usar su rostro y huella. */
export const WithdrawConsentDrawer = ({ open, ...form }: Props) => {
  const [saving, setSaving] = useState(false);
  return (
    <DrawerShell open={open} title="Retirar consentimiento biométrico" subtitle={form.employee.full_name} onClose={form.onClose} busy={saving}>
      <WithdrawForm {...form} saving={saving} setSaving={setSaving} />
    </DrawerShell>
  );
};
