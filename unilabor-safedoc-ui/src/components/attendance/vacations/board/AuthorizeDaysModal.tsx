import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { getRequest, resolveRequest } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { CalendarPerson, VacationRequestDetail } from '../../../../types/vacations';
import { notifySuccess, notifyWarning } from '../../../../utils/notify';
import { inputClass, labelClass, modalBackdropClass, modalPanelClass, primaryButtonClass, secondaryButtonClass } from '../../employees/ui';
import { Toggle } from '../../shared/Toggle';
import { HoverTip } from '../../../HoverTip';
import { fmtDate, sameRoleText, seniorityText } from '../vacationFormat';

interface AuthorizeDaysModalProps {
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

/**
 * Quien mas del mismo puesto principal tiene ese dia: nombre, estado, ingreso y
 * antiguedad. Las solicitudes vienen en `competitors`; quien no aparece ahi
 * tiene el dia como vacaciones ya autorizadas.
 */
const SameRoleDetail = ({ names, date, detail, today }: { names: string[]; date: string; detail: VacationRequestDetail; today: string }) => (
  <span className="block space-y-1.5">
    <span className="block text-[10px] font-semibold uppercase text-slate-300">Mismo puesto principal · {fmtDate(date)}</span>
    {names.map((name) => {
      const match = detail.competitors.find((row) => !row.is_current && row.employee_name === name && row.overlap_days.includes(date));
      const pending = match?.status === 'submitted';
      return (
        <span key={name} className="block">
          <span className="block font-semibold">{name}</span>
          <span className={`block ${pending ? 'text-amber-300' : 'text-emerald-300'}`}>
            {pending ? 'Pendiente de autorizar' : 'Vacaciones autorizadas'}
            {match?.folio ? ` · ${match.folio}` : ''}
          </span>
          {match ? (
            <span className="block font-normal text-slate-300">
              Ingreso {fmtDate(match.hire_date)} · {seniorityText(match.hire_date, today)}
              {match.hire_date ? ' de antigüedad' : ''}
            </span>
          ) : null}
        </span>
      );
    })}
  </span>
);

/**
 * Autorizar desde el calendario: muestra los dias de la solicitud del
 * colaborador para autorizarlos todos o solo algunos. Los que queden apagados
 * se rechazan: la resolucion de RH cierra la solicitud.
 */
export const AuthorizeDaysModal = ({ person, focusedDate, today, onClose, onResolved }: AuthorizeDaysModalProps) => {
  const [detail, setDetail] = useState<VacationRequestDetail | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState('');
  const [advance, setAdvance] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!person.request_id) return;
    let active = true;
    void getRequest(person.request_id)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setSelected(Object.fromEntries(data.days.map((day) => [keyOf(day.operation, day.date), true])));
      })
      .catch((err) => active && setError(getApiErrorMessage(err, 'No se pudo abrir la solicitud.')));
    return () => {
      active = false;
    };
  }, [person.request_id]);

  const total = detail?.days.length ?? 0;
  const count = useMemo(() => Object.values(selected).filter(Boolean).length, [selected]);
  const partial = count < total;
  const pending = detail?.status === 'submitted';
  const setAll = (value: boolean) => detail && setSelected(Object.fromEntries(detail.days.map((day) => [keyOf(day.operation, day.date), value])));

  const submit = async () => {
    if (!detail || count === 0) return;
    if (partial && notes.trim().length < MIN_NOTES) return setError(`Escribe el motivo de los días que no se autorizan (mínimo ${MIN_NOTES} caracteres).`);
    setSaving(true);
    setError('');
    try {
      const result = await resolveRequest(detail.id, {
        decisions: detail.days.map((day) => ({ date: day.date, operation: day.operation, approve: Boolean(selected[keyOf(day.operation, day.date)]) })),
        notes: notes.trim() || undefined,
        advance,
      });
      notifySuccess(result.status === 'approved' ? 'Solicitud autorizada.' : 'Solicitud autorizada de forma parcial.');
      result.warnings.forEach((warning) => notifyWarning(warning));
      onResolved();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo autorizar la solicitud.'));
    } finally {
      setSaving(false);
    }
  };

  const title = 'Autorizar días';
  return (
    <div className={modalBackdropClass} role="dialog" aria-modal="true" aria-label={title}>
      {/* Alto fijo: el aviso y el motivo aparecen al apagar dias sin mover el modal. */}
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
                <h3 className="text-xs font-bold uppercase text-[var(--color-brand-700)]">
                  Días solicitados · {count} de {total} por autorizar
                </h3>
                <div className="flex gap-1">
                  <button type="button" className="rounded-lg px-2 py-1 text-xs font-semibold text-[var(--color-brand-700)] hover:underline disabled:opacity-50" disabled={saving || count === total} onClick={() => setAll(true)}>
                    Todos
                  </button>
                  <button type="button" className="rounded-lg px-2 py-1 text-xs font-semibold text-[var(--color-brand-700)] hover:underline disabled:opacity-50" disabled={saving || count === 0} onClick={() => setAll(false)}>
                    Ninguno
                  </button>
                </div>
              </div>
              <ul className="grid gap-1 sm:grid-cols-2">
                {detail.days.map((day) => {
                  const key = keyOf(day.operation, day.date);
                  const on = Boolean(selected[key]);
                  const sameRole = detail.same_role[day.date] ?? [];
                  const text = `${day.operation === 'remove' ? 'Quitar ' : ''}${weekdayOf(day.date)} ${fmtDate(day.date)}`;
                  return (
                    <li key={key}>
                      <label
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-xs ${
                          day.date === focusedDate ? 'border-amber-400 bg-amber-50' : 'border-[rgba(15,23,42,0.08)]'
                        } ${on ? '' : 'opacity-60'}`}
                      >
                        <span>
                          <span className={`font-semibold ${day.operation === 'remove' ? 'text-rose-700' : ''}`}>{text}</span>
                          {day.date === focusedDate ? <span className="ml-1 text-[10px] text-amber-700">día elegido</span> : null}
                          {!day.working ? <span className="ml-1 text-[10px] text-[var(--unilabor-neutral)]">(no laborable)</span> : null}
                          {sameRole.length ? (
                            <HoverTip className="block text-[10px] text-amber-700" content={<SameRoleDetail names={sameRole} date={day.date} detail={detail} today={today} />}>
                              {sameRoleText(sameRole.length)}
                            </HoverTip>
                          ) : null}
                        </span>
                        <Toggle
                          checked={on}
                          disabled={saving}
                          ariaLabel={`Autorizar ${text}`}
                          title={on ? 'Se autoriza (clic para no autorizar)' : 'No se autoriza (clic para autorizar)'}
                          onChange={(next) => setSelected((current) => ({ ...current, [key]: next }))}
                        />
                      </label>
                    </li>
                  );
                })}
              </ul>
              {partial ? (
                <>
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    {count === 0
                      ? 'Enciende al menos un día. Para no autorizar ninguno usa «Rechazar».'
                      : `Los ${total - count} día(s) apagados quedan rechazados y la solicitud se cierra: para tomarlos después, el colaborador deberá pedirlos de nuevo.`}
                  </p>
                  <div>
                    <label className={labelClass} htmlFor="authorize-days-notes">Motivo de los días no autorizados</label>
                    <textarea id="authorize-days-notes" rows={2} className={inputClass} value={notes} maxLength={1000} onChange={(event) => setNotes(event.target.value)} />
                  </div>
                </>
              ) : null}
              <label className="flex items-center gap-2 text-xs">
                <Toggle checked={advance} disabled={saving} onChange={setAdvance} />
                <span title="Lo que exceda en enero–junio se descuenta del cupo de julio–diciembre.">Autorizar como adelanto si excede el cupo del semestre</span>
              </label>
            </>
          ) : null}
          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p> : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-[rgba(15,23,42,0.08)] px-5 py-3">
          <button type="button" className={secondaryButtonClass} disabled={saving} onClick={onClose}>Cancelar</button>
          <button type="button" className={primaryButtonClass} disabled={saving || !detail || !pending || count === 0} onClick={() => void submit()}>
            {saving ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
            {partial && count > 0 ? `Autorizar ${count} de ${total}` : 'Autorizar todo'}
          </button>
        </div>
      </div>
    </div>
  );
};
