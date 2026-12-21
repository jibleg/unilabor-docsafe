import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { getRequest, resolveRequest } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { CalendarPerson, VacationRequestDetail } from '../../../../types/vacations';
import { notifySuccess, notifyWarning } from '../../../../utils/notify';
import { inputClass, labelClass, modalBackdropClass, modalPanelClass, primaryButtonClass, secondaryButtonClass } from '../../employees/ui';
import { Toggle } from '../../shared/Toggle';
import { HoverTip } from '../../../HoverTip';
import { fmtDate, sameRoleText } from '../vacationFormat';
import { SameRoleDetail } from './SameRoleDetail';

type Choice = 'approve' | 'pending' | 'reject';

interface ResolveDaysModalProps {
  person: CalendarPerson;
  /** Dia elegido en el calendario ('YYYY-MM-DD'): se resalta en la lista. */
  focusedDate: string | null;
  /** Hoy ('YYYY-MM-DD'), para los años de antigüedad. */
  today: string;
  onClose: () => void;
  onResolved: () => void;
}

const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date.slice(0, 10)}T12:00:00Z`).getUTCDay()]!;
const keyOf = (operation: string, date: string) => `${operation}:${date}`;
const MIN_NOTES = 5;

const CHOICES: Array<{ value: Choice; label: string; on: string }> = [
  { value: 'approve', label: 'Autorizar', on: 'bg-emerald-600 text-white' },
  { value: 'pending', label: 'Pendiente', on: 'bg-amber-500 text-white' },
  { value: 'reject', label: 'Rechazar', on: 'bg-rose-600 text-white' },
];

const DECIDED = {
  approved: { label: 'Autorizado', className: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Rechazado', className: 'bg-rose-100 text-rose-800' },
} as const;

const CLOSED_MESSAGES: Record<string, string> = {
  approved: 'Solicitud completa: autorizada.',
  partially_approved: 'Solicitud completa: autorizada de forma parcial.',
  rejected: 'Solicitud completa: rechazada.',
};

/**
 * Resolver desde el calendario los dias de la solicitud de un colaborador: cada
 * dia pendiente se autoriza, se rechaza o se deja pendiente. Todos nacen en
 * pendiente (nada se resuelve por descuido) y los que sigan asi se resuelven
 * despues, hasta completar la solicitud.
 */
export const ResolveDaysModal = ({ person, focusedDate, today, onClose, onResolved }: ResolveDaysModalProps) => {
  const [detail, setDetail] = useState<VacationRequestDetail | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [notes, setNotes] = useState('');
  const [advance, setAdvance] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const openDays = useMemo(() => (detail?.days ?? []).filter((day) => day.decision === 'pending'), [detail]);

  useEffect(() => {
    if (!person.request_id) return;
    let active = true;
    void getRequest(person.request_id)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setChoices({});
      })
      .catch((err) => active && setError(getApiErrorMessage(err, 'No se pudo abrir la solicitud.')));
    return () => {
      active = false;
    };
  }, [person.request_id]);

  const total = openDays.length;
  const choiceOf = (day: { operation: string; date: string }): Choice => choices[keyOf(day.operation, day.date)] ?? 'pending';
  const approving = openDays.filter((day) => choiceOf(day) === 'approve');
  const rejecting = openDays.filter((day) => choiceOf(day) === 'reject');
  const decidedCount = approving.length + rejecting.length;
  const pending = detail?.status === 'submitted' && total > 0;
  const setAll = (value: Choice) => setChoices(Object.fromEntries(openDays.map((day) => [keyOf(day.operation, day.date), value])));

  const submit = async () => {
    if (!detail || decidedCount === 0) return;
    if (rejecting.length > 0 && notes.trim().length < MIN_NOTES) return setError(`Escribe el motivo del rechazo (mínimo ${MIN_NOTES} caracteres).`);
    setSaving(true);
    setError('');
    try {
      const result = await resolveRequest(detail.id, {
        decisions: openDays
          .filter((day) => choiceOf(day) !== 'pending')
          .map((day) => ({ date: day.date, operation: day.operation, approve: choiceOf(day) === 'approve' })),
        notes: rejecting.length > 0 ? notes.trim() : undefined,
        advance: approving.length > 0 ? advance : false,
      });
      const done = [approving.length ? `${approving.length} autorizado(s)` : null, rejecting.length ? `${rejecting.length} rechazado(s)` : null].filter(Boolean).join(' y ');
      notifySuccess(result.pending_days > 0 ? `Días: ${done}; ${result.pending_days} siguen pendientes.` : (CLOSED_MESSAGES[result.status] ?? 'Solicitud resuelta.'));
      result.warnings.forEach((warning) => notifyWarning(warning));
      onResolved();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo guardar la resolución.'));
    } finally {
      setSaving(false);
    }
  };

  const title = 'Resolver días';
  const bulkClass = 'rounded-lg px-2 py-1 text-xs font-semibold hover:underline disabled:opacity-50';
  return (
    <div className={modalBackdropClass} role="dialog" aria-modal="true" aria-label={title}>
      {/* Alto fijo: el aviso y el motivo aparecen sin mover el modal. */}
      <div className={`${modalPanelClass} h-[600px] max-w-lg`}>
        <div className="border-b border-[rgba(15,23,42,0.08)] px-5 py-4">
          <h2 className="text-base font-bold text-[var(--color-brand-700)]">{title}</h2>
          <p className="mt-1 text-sm font-semibold">{person.full_name}</p>
          <p className="text-xs text-[var(--unilabor-neutral)]">
            {[detail?.folio ?? person.folio, person.position, person.branch_name].filter(Boolean).join(' · ')}
          </p>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-sm">
          {!detail && !error ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}
          {detail && !pending ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">La solicitud ya fue resuelta o retirada.</p> : null}
          {detail && pending ? (
            <>
              {detail.allotment ? (
                <p className="text-xs text-[var(--unilabor-neutral)]">
                  Cupo del semestre: <span className="font-semibold text-[var(--unilabor-ink)]">{detail.allotment.used_days}</span> usados ·{' '}
                  <span className="font-semibold text-[var(--unilabor-ink)]">{detail.allotment.pending_days}</span> en análisis ·{' '}
                  <span className="font-semibold text-[var(--unilabor-ink)]">{detail.allotment.available_days}</span> libres
                </p>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase text-[var(--color-brand-700)]">Días pendientes ({total})</h3>
                <div className="flex items-center gap-1 text-xs">
                  <span className="text-[var(--unilabor-neutral)]">Todos:</span>
                  <button type="button" className={`${bulkClass} text-emerald-700`} disabled={saving} onClick={() => setAll('approve')}>Autorizar</button>
                  <button type="button" className={`${bulkClass} text-amber-700`} disabled={saving} onClick={() => setAll('pending')}>Pendiente</button>
                  <button type="button" className={`${bulkClass} text-rose-700`} disabled={saving} onClick={() => setAll('reject')}>Rechazar</button>
                </div>
              </div>
              <ul className="space-y-1">
                {detail.days.map((day) => {
                  const key = keyOf(day.operation, day.date);
                  const decided = day.decision === 'pending' ? null : DECIDED[day.decision];
                  const choice = choiceOf(day);
                  const sameRole = detail.same_role[day.date] ?? [];
                  const text = `${day.operation === 'remove' ? 'Quitar ' : ''}${weekdayOf(day.date)} ${fmtDate(day.date)}`;
                  return (
                    <li
                      key={key}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-xs ${
                        day.date === focusedDate ? 'border-amber-400 bg-amber-50' : 'border-[rgba(15,23,42,0.08)]'
                      }`}
                    >
                      <span>
                        <span className={`font-semibold ${day.operation === 'remove' ? 'text-rose-700' : ''}`}>{text}</span>
                        {!day.working ? <span className="ml-1 text-[10px] text-[var(--unilabor-neutral)]">(no laborable)</span> : null}
                        {sameRole.length ? (
                          <HoverTip className="block text-[10px] text-amber-700" content={<SameRoleDetail names={sameRole} date={day.date} detail={detail} today={today} />}>
                            {sameRoleText(sameRole.length)}
                          </HoverTip>
                        ) : null}
                      </span>
                      {decided ? (
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${decided.className}`}>{decided.label}</span>
                      ) : (
                        <span role="radiogroup" aria-label={text} className="inline-flex shrink-0 overflow-hidden rounded-lg border border-[rgba(15,23,42,0.12)] bg-white">
                          {CHOICES.map((option) => (
                            <button
                              key={option.value}
                              type="button"
                              role="radio"
                              aria-checked={choice === option.value}
                              disabled={saving}
                              className={`px-2 py-1 text-[11px] font-semibold transition ${choice === option.value ? option.on : 'text-[var(--unilabor-neutral)] hover:bg-slate-100'}`}
                              onClick={() => setChoices((current) => ({ ...current, [key]: option.value }))}
                            >
                              {option.label}
                            </button>
                          ))}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {decidedCount === 0
                  ? 'Marca al menos un día para autorizar o rechazar.'
                  : `${approving.length} por autorizar · ${rejecting.length} por rechazar · ${total - decidedCount} siguen pendientes${total - decidedCount > 0 ? ': podrás resolverlos después' : ''}.`}
              </p>
              {rejecting.length > 0 ? (
                <div>
                  <label className={labelClass} htmlFor="resolve-days-notes">Motivo del rechazo</label>
                  <textarea id="resolve-days-notes" rows={2} className={inputClass} value={notes} maxLength={1000} onChange={(event) => setNotes(event.target.value)} />
                  <p className="mt-1 text-[11px] text-[var(--unilabor-neutral)]">El colaborador verá el motivo.</p>
                </div>
              ) : null}
              {approving.length > 0 ? (
                <label className="flex items-center gap-2 text-xs">
                  <Toggle checked={advance} disabled={saving} onChange={setAdvance} />
                  <span>Autorizar como adelanto si excede el cupo del semestre</span>
                </label>
              ) : null}
            </>
          ) : null}
          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p> : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-[rgba(15,23,42,0.08)] px-5 py-3">
          <button type="button" className={secondaryButtonClass} disabled={saving} onClick={onClose}>Cancelar</button>
          <button type="button" className={primaryButtonClass} disabled={saving || !detail || !pending || decidedCount === 0} onClick={() => void submit()}>
            {saving ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
            Guardar {decidedCount > 0 ? `(${decidedCount} de ${total})` : ''}
          </button>
        </div>
      </div>
    </div>
  );
};
