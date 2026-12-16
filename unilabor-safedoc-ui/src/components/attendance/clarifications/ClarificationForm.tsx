import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { requestClarification, type ClarificationKind, type DayDetail } from '../../../api/service.api-my-attendance';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifySuccess } from '../../../utils/notify';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../employees/ui';
import { AttachmentPicker } from '../incidents/AttachmentPicker';
import { asksFor, KIND_LABEL, suggestKind, validateClarification } from './clarificationHelpers';

interface Props {
  date: string;
  day: DayDetail;
  saving: boolean;
  setSaving: (value: boolean) => void;
  onCancel: () => void;
  onSent: () => void;
}

/** Solicitud de aclaración de un día; RH la responde. */
export const ClarificationForm = ({ date, day, saving, setSaving, onCancel, onSent }: Props) => {
  const [kind, setKind] = useState<ClarificationKind>(() => suggestKind(day.result, day.punches));
  const [entry, setEntry] = useState('');
  const [exit, setExit] = useState('');
  const [comment, setComment] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const asks = asksFor(kind);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const form = { kind, requested_in: asks.in ? entry : '', requested_out: asks.out ? exit : '', comment: comment.trim() };
    const invalid = validateClarification(form);
    setError(invalid ?? '');
    if (invalid) return;
    setSaving(true);
    try {
      await requestClarification({ ...form, work_date: date, file: files[0] ?? null });
      notifySuccess('Aclaración enviada a Recursos Humanos.');
      onSent();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo enviar tu aclaración.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-4 rounded-2xl border border-[rgba(15,23,42,0.1)] p-4" onSubmit={(event) => void submit(event)}>
      <div>
        <label className={labelClass} htmlFor="clarify-kind">¿Qué ocurrió?</label>
        <select id="clarify-kind" className={`${inputClass} h-[42px]`} value={kind} onChange={(event) => setKind(event.target.value as ClarificationKind)}>
          {(Object.keys(KIND_LABEL) as ClarificationKind[]).map((value) => <option key={value} value={value}>{KIND_LABEL[value]}</option>)}
        </select>
      </div>
      {asks.in || asks.out ? (
        <div className="grid grid-cols-2 gap-3">
          {asks.in ? (
            <div>
              <label className={labelClass} htmlFor="clarify-in">Entrada correcta</label>
              <input id="clarify-in" type="time" className={`${inputClass} h-[42px]`} value={entry} onChange={(event) => setEntry(event.target.value)} />
            </div>
          ) : null}
          {asks.out ? (
            <div>
              <label className={labelClass} htmlFor="clarify-out">Salida correcta</label>
              <input id="clarify-out" type="time" className={`${inputClass} h-[42px]`} value={exit} onChange={(event) => setExit(event.target.value)} />
            </div>
          ) : null}
        </div>
      ) : null}
      <div>
        <label className={labelClass} htmlFor="clarify-comment">Comentario</label>
        <textarea id="clarify-comment" rows={3} maxLength={1000} className={inputClass} value={comment} onChange={(event) => setComment(event.target.value)} />
      </div>
      <AttachmentPicker files={files} onChange={setFiles} max={1} />
      {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} disabled={saving} onClick={onCancel}>Cancelar</button>
        <button type="submit" className={primaryButtonClass} disabled={saving}>
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} aria-hidden />} Enviar
        </button>
      </div>
    </form>
  );
};
