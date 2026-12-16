import { useState, type FormEvent } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { getApiErrorMessage } from '../../../api/service';
import { deleteBiometrics, type RetentionRow } from '../../../api/service.api-attendance-retention';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../employees/ui';
import { DrawerShell } from '../schedule/DrawerShell';
import { formatDate } from '../shared/format';

interface Props {
  open: boolean;
  row: RetentionRow | null;
  onClose: () => void;
  onDeleted: () => void;
}

const DeleteForm = ({ row, onClose, onDeleted, saving, setSaving }: Omit<Props, 'open' | 'row'> & { row: RetentionRow; saving: boolean; setSaving: (value: boolean) => void }) => {
  const [reason, setReason] = useState('Plazo cumplido tras la baja');
  const valid = reason.trim().length >= 5;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setSaving(true);
    try {
      await deleteBiometrics(row.employee_id, reason.trim());
      notifySuccess('Biométricos eliminados. Quedó la constancia.');
      onDeleted();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudieron eliminar los biométricos.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <p className="rounded-2xl bg-rose-50 p-3 text-sm text-rose-900">
        Se elimina su fotografía de rostro de SafeDoc; el reloj ya no lo tiene registrado. No se puede deshacer. Sus checadas y resultados se conservan.
      </p>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div><dt className={labelClass}>Baja</dt><dd>{formatDate(row.terminated_on)}</dd></div>
        <div><dt className={labelClass}>Plazo cumplido</dt><dd>{formatDate(row.due_on)}</dd></div>
      </dl>
      <label className="block">
        <span className={labelClass}>Motivo</span>
        <textarea className={inputClass} rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="submit" className={primaryButtonClass} disabled={saving || !valid}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} Eliminar
        </button>
      </div>
    </form>
  );
};

export const DeleteBiometricsDrawer = ({ open, row, ...form }: Props) => {
  const [saving, setSaving] = useState(false);
  return (
    <DrawerShell open={open} title="Eliminar biométricos" subtitle={row?.full_name} onClose={form.onClose} busy={saving}>
      {row ? <DeleteForm {...form} row={row} saving={saving} setSaving={setSaving} /> : null}
    </DrawerShell>
  );
};
