import { useState } from 'react';
import { ClockPlus, Loader2 } from 'lucide-react';
import { getApiErrorMessage } from '../../../api/service';
import { authorizeOvertime, type AttendanceDay } from '../../../api/service.api-attendance-days';
import { notifySuccess } from '../../../utils/notify';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../punches/formStyles';
import { DrawerShell } from '../schedule/DrawerShell';
import { formatClock, formatDate, formatTime } from '../shared/format';
import { useLastValue } from './useLastValue';

interface Props {
  day: AttendanceDay | null;
  onClose: () => void;
  onDone: () => void;
}

interface FormProps extends Omit<Props, 'day'> {
  day: AttendanceDay;
  saving: boolean;
  setSaving: (value: boolean) => void;
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className={labelClass}>{label}</dt>
    <dd className="text-sm font-semibold text-[var(--unilabor-ink)]">{value}</dd>
  </div>
);

const Form = ({ day, saving, setSaving, onClose, onDone }: FormProps) => {
  const [hours, setHours] = useState(String(day.unauthorized_hours));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = Number(hours);
    if (!(value > 0)) return setError('Indica las horas.');
    if (value > day.unauthorized_hours) return setError(`El excedente es de ${day.unauthorized_hours} h.`);
    if (reason.trim().length < 5) return setError('Escribe el motivo (mínimo 5 caracteres).');
    setError('');
    setSaving(true);
    try {
      await authorizeOvertime(day.employee.id, day.work_date, { hours: value, reason: reason.trim() });
      notifySuccess('Horas extra autorizadas.');
      onDone();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudieron autorizar las horas extra.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={(event) => void submit(event)}>
      <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-[rgba(15,23,42,0.1)] p-3 sm:grid-cols-4">
        <Fact label="Horario" value={day.expected_start_time ? `${formatClock(day.expected_start_time)} – ${formatClock(day.expected_end_time)}` : 'Sin turno'} />
        <Fact label="Entrada" value={formatTime(day.clock_in_at)} />
        <Fact label="Salida" value={formatTime(day.clock_out_at)} />
        <Fact label="Excedente" value={`${day.unauthorized_hours} h`} />
      </dl>
      <div>
        <label className={labelClass} htmlFor="overtime-hours">Horas por autorizar</label>
        <input id="overtime-hours" type="number" min={0.01} max={day.unauthorized_hours} step={0.01} className={`${inputClass} h-[42px]`} value={hours} onChange={(event) => setHours(event.target.value)} />
      </div>
      <div>
        <label className={labelClass} htmlFor="overtime-reason">Motivo</label>
        <textarea id="overtime-reason" rows={3} maxLength={500} className={inputClass} value={reason} onChange={(event) => setReason(event.target.value)} />
      </div>
      {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="submit" className={primaryButtonClass} disabled={saving}>
          {saving ? <Loader2 size={15} className="animate-spin" /> : <ClockPlus size={15} aria-hidden />} Autorizar
        </button>
      </div>
    </form>
  );
};

/** Reconoce como hora extra el excedente de un día. */
export const AuthorizeOvertimeDrawer = ({ day, onClose, onDone }: Props) => {
  const [saving, setSaving] = useState(false);
  const shown = useLastValue(day);
  return (
    <DrawerShell open={day !== null} title="Autorizar extra" {...(shown ? { subtitle: `${shown.employee.full_name} · ${formatDate(shown.work_date)}` } : {})} onClose={onClose} busy={saving}>
      {shown ? <Form key={shown.id} day={shown} saving={saving} setSaving={setSaving} onClose={onClose} onDone={onDone} /> : null}
    </DrawerShell>
  );
};
