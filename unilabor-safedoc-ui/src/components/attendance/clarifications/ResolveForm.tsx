import { useEffect, useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { listIncidentTypes, type IncidentType } from '../../../api/service.api-attendance-incidents';
import { acceptClarification, rejectClarification, type ClarificationDetail, type SuggestedPunch } from '../../../api/service.api-my-attendance';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifySuccess, notifyWarning } from '../../../utils/notify';
import { SearchableSelect } from '../../SearchableSelect';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../employees/ui';
import { addDaysIso } from '../shared/format';

interface Props {
  detail: ClarificationDetail;
  saving: boolean;
  setSaving: (value: boolean) => void;
  onResolved: () => void;
}

type Way = 'punches' | 'incident';
const fieldClass = `${inputClass} h-[42px]`;

/** Respuesta de RH: aceptar con checadas o con una incidencia, o rechazar con motivo. */
export const ResolveForm = ({ detail, saving, setSaving, onResolved }: Props) => {
  const { clarification, suggested_punches: suggested, day } = detail;
  const suggestedOut = suggested.find((item) => item.punch_type === 'out');
  const [way, setWay] = useState<Way>(clarification.kind === 'absence' ? 'incident' : 'punches');
  const [entry, setEntry] = useState(suggested.find((item) => item.punch_type === 'in')?.time ?? '');
  const [exit, setExit] = useState(suggestedOut?.time ?? '');
  const [types, setTypes] = useState<IncidentType[]>([]);
  const [typeId, setTypeId] = useState('');
  const [hours, setHours] = useState('');
  const [response, setResponse] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    listIncidentTypes()
      .then((list) => active && setTypes(list))
      .catch((err) => active && setError(getApiErrorMessage(err, 'No se pudieron cargar los tipos de incidencia.')));
    return () => { active = false; };
  }, []);

  const type = types.find((item) => String(item.id) === typeId);
  const start = entry || day.result?.expected_start_time || '';
  const exitNextDay = Boolean(exit && start && exit <= start);

  const run = async (action: () => Promise<{ warnings: string[] } | void>, message: string) => {
    setError('');
    setSaving(true);
    try {
      const result = await action();
      notifySuccess(message);
      result?.warnings.forEach((warning) => notifyWarning(warning));
      onResolved();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo responder la aclaración.'));
    } finally {
      setSaving(false);
    }
  };

  const accept = () => {
    const note = response.trim() ? { response: response.trim() } : {};
    if (way === 'punches') {
      const punches: SuggestedPunch[] = [];
      if (entry) punches.push({ punch_type: 'in', date: clarification.work_date, time: entry });
      if (exit) punches.push({ punch_type: 'out', date: exitNextDay ? addDaysIso(clarification.work_date, 1) : clarification.work_date, time: exit });
      if (punches.length === 0) return setError('Indica la entrada o la salida.');
      return void run(() => acceptClarification(clarification.id, { ...note, punches }), 'Aclaración aceptada.');
    }
    if (!type) return setError('Elige el tipo de incidencia.');
    if (type.is_hourly && !(Number(hours) > 0)) return setError('Indica las horas.');
    if (type.requires_attachment && !clarification.file_name) return setError('Este tipo exige comprobante y la solicitud no trae archivo. Captura la incidencia desde su pestaña.');
    return void run(
      () => acceptClarification(clarification.id, { ...note, incident: { incident_type_id: type.id, ...(type.is_hourly ? { hours: Number(hours) } : {}) } }),
      'Aclaración aceptada.',
    );
  };

  const reject = () => {
    if (response.trim().length < 5) return setError('Para rechazar, escribe el motivo en la respuesta.');
    return void run(() => rejectClarification(clarification.id, response.trim()), 'Aclaración rechazada.');
  };

  return (
    <section className="space-y-4 rounded-2xl border border-[rgba(15,23,42,0.1)] bg-slate-50 p-4">
      <div>
        <label className={labelClass} htmlFor="resolve-way">Corregir con</label>
        <select id="resolve-way" className={fieldClass} value={way} onChange={(event) => setWay(event.target.value as Way)}>
          <option value="punches">Checadas manuales</option>
          <option value="incident">Incidencia</option>
        </select>
      </div>
      {way === 'punches' ? (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass} htmlFor="resolve-in">Entrada</label>
            <input id="resolve-in" type="time" className={fieldClass} value={entry} onChange={(event) => setEntry(event.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="resolve-out">Salida</label>
            <input id="resolve-out" type="time" className={fieldClass} value={exit} onChange={(event) => setExit(event.target.value)} />
            {exitNextDay ? <p className="mt-1 text-xs text-slate-500">Se registra al día siguiente.</p> : null}
          </div>
        </div>
      ) : (
        <div className={`grid gap-3 ${type?.is_hourly ? 'grid-cols-[1fr_110px]' : ''}`}>
          <div>
            <label className={labelClass} htmlFor="resolve-type">Tipo de incidencia</label>
            <SearchableSelect id="resolve-type" value={typeId} onChange={setTypeId} placeholder="Elige…" searchPlaceholder="Buscar tipo" options={types.map((item) => ({ value: String(item.id), label: item.name }))} />
          </div>
          {type?.is_hourly ? (
            <div>
              <label className={labelClass} htmlFor="resolve-hours">Horas</label>
              <input id="resolve-hours" type="number" min={0.25} max={24} step={0.25} className={fieldClass} value={hours} onChange={(event) => setHours(event.target.value)} />
            </div>
          ) : null}
        </div>
      )}
      <div>
        <label className={labelClass} htmlFor="resolve-response">Respuesta al colaborador</label>
        <textarea id="resolve-response" rows={2} maxLength={500} className={inputClass} value={response} onChange={(event) => setResponse(event.target.value)} />
      </div>
      {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} disabled={saving} onClick={reject}><X size={15} aria-hidden /> Rechazar</button>
        <button type="button" className={primaryButtonClass} disabled={saving} onClick={accept}>
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} aria-hidden />} Aceptar
        </button>
      </div>
    </section>
  );
};
