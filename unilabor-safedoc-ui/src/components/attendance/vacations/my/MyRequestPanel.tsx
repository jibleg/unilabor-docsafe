import { useEffect, useMemo, useState } from 'react';
import { Loader2, Send, Trash2 } from 'lucide-react';
import { getMyColleagues, previewMine, submitMine } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { SearchableSelect } from '../../../SearchableSelect';
import { SignaturePad } from '../../../helpdesk/SignaturePad';
import type { DraftEvaluation } from '../../../../types/vacations';
import { notifySuccess, notifyWarning } from '../../../../utils/notify';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../../employees/ui';
import { EvaluationBox } from '../EvaluationBox';
import { describeDates } from '../vacationFormat';

export type MyKind = 'request' | 'privileged_change' | 'force_majeure';

interface MyRequestPanelProps {
  kind: MyKind;
  kinds: Array<[MyKind, string]>;
  onKindChange: (kind: MyKind) => void;
  addDays: Set<string>;
  removeDays: Set<string>;
  onClear: () => void;
  onSubmitted: () => void;
}

/** Panel lateral de la solicitud: tipo, validacion en linea, suplente, motivo y firma grafica. */
export const MyRequestPanel = ({ kind, kinds, onKindChange, addDays, removeDays, onClear, onSubmitted }: MyRequestPanelProps) => {
  const [evaluation, setEvaluation] = useState<DraftEvaluation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [substitute, setSubstitute] = useState('');
  const [colleagues, setColleagues] = useState<Array<{ value: string; label: string; hint?: string }>>([]);
  const [signature, setSignature] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const addList = useMemo(() => [...addDays].sort(), [addDays]);
  const removeList = useMemo(() => [...removeDays].sort(), [removeDays]);

  useEffect(() => {
    void getMyColleagues()
      .then((list) => setColleagues(list.map((item) => ({ value: String(item.id), label: item.full_name, hint: item.position ?? undefined }))))
      .catch(() => setColleagues([]));
  }, []);

  useEffect(() => {
    if (addList.length === 0 && removeList.length === 0) {
      setEvaluation(null);
      setError('');
      return;
    }
    let active = true;
    setLoading(true);
    const handle = window.setTimeout(() => {
      previewMine({ kind, add_days: addList, remove_days: removeList })
        .then((result) => {
          if (!active) return;
          setEvaluation(result);
          setError('');
        })
        .catch((err) => active && setError(getApiErrorMessage(err, 'No se pudieron revisar las fechas.')))
        .finally(() => active && setLoading(false));
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [kind, addList, removeList]);

  const needsReason = kind === 'force_majeure';
  const canSend =
    !sending && !loading && evaluation !== null && evaluation.errors.length === 0 && Boolean(signature) && (!needsReason || reason.trim().length >= 5);

  const send = async () => {
    if (!signature) return;
    setSending(true);
    try {
      const result = await submitMine({
        kind,
        add_days: addList,
        remove_days: removeList,
        reason: reason.trim() || undefined,
        substitute_employee_id: substitute ? Number(substitute) : undefined,
        signature,
      });
      notifySuccess(`Enviada a Recursos Humanos con folio ${result.folio}.`);
      result.warnings.forEach((warning) => notifyWarning(warning));
      setReason('');
      setSubstitute('');
      onSubmitted();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo enviar tu solicitud.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <span className={labelClass}>Trámite</span>
        <div className="flex flex-wrap gap-1.5">
          {kinds.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => onKindChange(value)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                kind === value ? 'bg-[var(--color-brand-700)] text-white' : 'bg-[rgba(191,212,230,0.35)] text-[var(--color-brand-700)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-[var(--unilabor-neutral)]">
          {kind === 'request'
            ? 'Toca los días libres del calendario para agregarlos.'
            : 'Toca un día aprobado (verde) para quitarlo y un día libre para agregarlo.'}
        </p>
      </div>
      <div className="min-h-[2.5rem] rounded-lg bg-[rgba(248,251,253,0.95)] px-3 py-2 text-xs">
        {removeList.length ? <p><span className="font-semibold text-rose-700">Se quitan:</span> {describeDates(removeList)}</p> : null}
        {addList.length ? <p><span className="font-semibold text-[var(--color-brand-700)]">Se agregan:</span> {describeDates(addList)}</p> : null}
        {!addList.length && !removeList.length ? <p className="text-[var(--unilabor-neutral)]">Sin días elegidos.</p> : null}
      </div>
      <EvaluationBox evaluation={evaluation} loading={loading} error={error} />
      <div>
        <span className={labelClass}>Suplente (opcional)</span>
        <SearchableSelect value={substitute} options={colleagues} onChange={setSubstitute} placeholder="Sin suplente" emptyLabel="Sin suplente" />
      </div>
      <div>
        <label className={labelClass} htmlFor="vacation-reason">
          Motivo {needsReason ? '(obligatorio)' : '(opcional)'}
        </label>
        <textarea id="vacation-reason" rows={2} className={inputClass} value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} />
      </div>
      <SignaturePad label="Firma de quien solicita" hint="Traza tu firma con el dedo o el ratón." onChange={setSignature} />
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onClear} title="Quitar los días elegidos">
          <Trash2 size={16} aria-hidden="true" /> Limpiar
        </button>
        <button type="button" className={primaryButtonClass} disabled={!canSend} onClick={() => void send()}>
          {sending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />} Enviar a RH
        </button>
      </div>
    </div>
  );
};
