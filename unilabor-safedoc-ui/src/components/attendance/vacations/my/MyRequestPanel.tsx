import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CalendarPlus, CalendarX2, Eraser, LifeBuoy, Loader2, MousePointerClick, Send, ShieldCheck, X, type LucideIcon } from 'lucide-react';
import { previewMine, submitMine } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { SignaturePad } from '../../../helpdesk/SignaturePad';
import type { DraftEvaluation } from '../../../../types/vacations';
import { notifySuccess, notifyWarning } from '../../../../utils/notify';
import { inputClass } from '../../employees/ui';
import { EvaluationBox } from '../EvaluationBox';
import { SubmitConfirmModal } from './SubmitConfirmModal';
import { ATTENDANCE_COLORS } from './vacationPalette';

export type MyKind = 'request' | 'privileged_change' | 'force_majeure';

interface MyRequestPanelProps {
  kind: MyKind;
  kinds: Array<[MyKind, string]>;
  onKindChange: (kind: MyKind) => void;
  addDays: Set<string>;
  removeDays: Set<string>;
  /** Quita un dia de la seleccion (desde su chip). */
  onUnselect: (date: string) => void;
  onClear: () => void;
  onSubmitted: () => void;
}

const KIND_INFO: Record<MyKind, { icon: LucideIcon; hint: string }> = {
  request: { icon: CalendarPlus, hint: 'Elige días libres' },
  privileged_change: { icon: ShieldCheck, hint: 'Mueve días aprobados' },
  force_majeure: { icon: LifeBuoy, hint: 'Imprevisto justificado' },
};

const gradient = `linear-gradient(120deg, ${ATTENDANCE_COLORS[0]}, ${ATTENDANCE_COLORS[1]})`;

const chipDate = (date: string): string =>
  new Date(`${date}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '').replace(/ de /g, ' ');

/** Paso numerado del panel. */
const Step = ({ n, title, done, aside, children }: { n: number; title: string; done?: boolean; aside?: ReactNode; children: ReactNode }) => (
  <div className="relative pl-9">
    <span
      className={`absolute left-0 top-0 inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-black transition ${
        done ? 'text-white shadow-md' : 'bg-[rgba(191,212,230,0.45)] text-[var(--color-brand-700)]'
      }`}
      style={done ? { background: gradient } : undefined}
      aria-hidden="true"
    >
      {n}
    </span>
    <div className="mb-1.5 flex min-h-6 items-center justify-between gap-2">
      <p className="text-xs font-bold uppercase tracking-wide text-[var(--unilabor-ink)]">{title}</p>
      {aside}
    </div>
    {children}
  </div>
);

/** Panel lateral de la solicitud, en pasos: tramite, dias (chips), revision en linea, motivo y firma grafica. */
export const MyRequestPanel = ({ kind, kinds, onKindChange, addDays, removeDays, onUnselect, onClear, onSubmitted }: MyRequestPanelProps) => {
  const [evaluation, setEvaluation] = useState<DraftEvaluation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const addList = useMemo(() => [...addDays].sort(), [addDays]);
  const removeList = useMemo(() => [...removeDays].sort(), [removeDays]);
  const chosen = addList.length + removeList.length;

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
  const reasonOk = !needsReason || reason.trim().length >= 5;
  const reviewOk = !loading && evaluation !== null && evaluation.errors.length === 0;
  const canSend = !sending && reviewOk && Boolean(signature) && reasonOk;

  const send = async () => {
    if (!signature) return;
    setSending(true);
    try {
      const result = await submitMine({ kind, add_days: addList, remove_days: removeList, reason: reason.trim() || undefined, signature });
      notifySuccess(`Enviada a Recursos Humanos con folio ${result.folio}.`);
      result.warnings.forEach((warning) => notifyWarning(warning));
      setReason('');
      setConfirming(false);
      onSubmitted();
    } catch (err) {
      setConfirming(false);
      setError(getApiErrorMessage(err, 'No se pudo enviar tu solicitud.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <Step n={1} title="Trámite" done>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${kinds.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label="Trámite">
          {kinds.map(([value, label]) => {
            const { icon: Icon, hint } = KIND_INFO[value];
            const active = kind === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onKindChange(value)}
                className={`flex flex-col items-start gap-1 rounded-2xl px-3 py-2.5 text-left transition ${
                  active ? 'text-white shadow-lg' : 'bg-[rgba(248,251,253,0.95)] text-[var(--unilabor-ink)] ring-1 ring-[rgba(0,65,106,0.08)] hover:ring-[rgba(236,72,153,0.4)]'
                }`}
                style={active ? { background: gradient, boxShadow: `0 10px 20px -12px ${ATTENDANCE_COLORS[1]}` } : undefined}
              >
                <Icon size={16} aria-hidden="true" />
                <span className="text-xs font-bold leading-tight">{label}</span>
                <span className={`text-[10px] leading-tight ${active ? 'text-white/85' : 'text-[var(--unilabor-neutral)]'}`}>{hint}</span>
              </button>
            );
          })}
        </div>
      </Step>

      <Step
        n={2}
        title={chosen ? `Tus días · ${chosen}` : 'Tus días'}
        done={chosen > 0}
        aside={
          chosen ? (
            <button type="button" onClick={onClear} className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--unilabor-neutral)] hover:text-rose-600">
              <Eraser size={12} aria-hidden="true" /> Quitar todos
            </button>
          ) : null
        }
      >
        {chosen === 0 ? (
          <div className="flex items-center gap-2 rounded-2xl border-2 border-dashed border-[rgba(236,72,153,0.3)] bg-[rgba(253,242,248,0.6)] px-3 py-3 text-xs text-[var(--unilabor-neutral)]">
            <MousePointerClick size={18} className="shrink-0 text-pink-500" aria-hidden="true" />
            {kind === 'request' ? 'Toca los días libres del calendario para agregarlos.' : 'Toca un día aprobado (verde) para quitarlo y un día libre para agregarlo.'}
          </div>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {removeList.map((date) => (
              <li key={`r-${date}`} className="myv-rise inline-flex items-center gap-1 rounded-full bg-rose-50 py-1 pl-2.5 pr-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
                <CalendarX2 size={12} aria-hidden="true" />
                <span className="line-through">{chipDate(date)}</span>
                <button type="button" onClick={() => onUnselect(date)} className="rounded-full p-0.5 hover:bg-rose-100" aria-label={`Ya no quitar ${chipDate(date)}`}>
                  <X size={12} aria-hidden="true" />
                </button>
              </li>
            ))}
            {addList.map((date) => (
              <li key={`a-${date}`} className="myv-rise inline-flex items-center gap-1 rounded-full py-1 pl-2.5 pr-1 text-xs font-semibold text-white shadow-sm" style={{ background: gradient }}>
                <CalendarPlus size={12} aria-hidden="true" />
                {chipDate(date)}
                <button type="button" onClick={() => onUnselect(date)} className="rounded-full p-0.5 hover:bg-white/20" aria-label={`Quitar ${chipDate(date)}`}>
                  <X size={12} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Step>

      {chosen > 0 ? (
        <Step n={3} title="Revisión" done={reviewOk}>
          <EvaluationBox evaluation={evaluation} loading={loading} error={error} />
        </Step>
      ) : null}

      <Step n={chosen > 0 ? 4 : 3} title={needsReason ? 'Motivo · obligatorio' : 'Motivo · opcional'} done={needsReason ? reasonOk : reason.trim().length > 0}>
        <textarea
          id="vacation-reason"
          aria-label="Motivo"
          rows={2}
          className={`${inputClass} rounded-2xl`}
          placeholder={needsReason ? 'Explica el imprevisto (mínimo 5 caracteres)…' : 'Algo que RH deba saber…'}
          value={reason}
          maxLength={1000}
          onChange={(event) => setReason(event.target.value)}
        />
      </Step>

      <Step n={chosen > 0 ? 5 : 4} title="Firma" done={Boolean(signature)}>
        <SignaturePad label="Firma de quien solicita" hint="Traza tu firma con el dedo o el ratón." onChange={setSignature} />
      </Step>

      <button
        type="button"
        disabled={!canSend}
        onClick={() => setConfirming(true)}
        className="group inline-flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold text-white shadow-lg transition enabled:hover:-translate-y-0.5 enabled:hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-40"
        style={{ background: gradient, boxShadow: canSend ? `0 14px 28px -14px ${ATTENDANCE_COLORS[1]}` : undefined }}
      >
        {sending ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Send size={18} className="transition group-enabled:group-hover:translate-x-0.5" aria-hidden="true" />}
        Enviar a RH{chosen ? ` · ${chosen} día${chosen === 1 ? '' : 's'}` : ''}
      </button>
      {!canSend && chosen > 0 && !sending ? (
        <p className="-mt-3 text-center text-[11px] text-[var(--unilabor-neutral)]">
          {!reviewOk ? 'Revisa las fechas para continuar.' : !reasonOk ? 'Escribe el motivo.' : !signature ? 'Falta tu firma.' : ''}
        </p>
      ) : null}
      {confirming && evaluation && signature ? (
        <SubmitConfirmModal
          kindLabel={kinds.find(([value]) => value === kind)?.[1] ?? 'Solicitud'}
          addList={addList}
          removeList={removeList}
          evaluation={evaluation}
          reason={reason}
          signature={signature}
          sending={sending}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void send()}
        />
      ) : null}
    </div>
  );
};
