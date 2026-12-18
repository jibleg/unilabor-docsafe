import { useState } from 'react';
import { Check, FileText, Loader2, X } from 'lucide-react';
import { getRequest, resolveRequest } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { CalendarPerson, GridDay } from '../../../../types/vacations';
import { confirmAction } from '../../../../utils/confirm';
import { notifyError, notifySuccess, notifyWarning } from '../../../../utils/notify';
import { cardClass, iconButtonClass } from '../../employees/ui';
import { ReasonModal } from '../ReasonModal';
import { bySeniority, dayTooltip, describeDates, fmtDate, seniorityText } from '../vacationFormat';

interface DayRequestsPanelProps {
  date: string | null;
  day: GridDay | null;
  people: CalendarPerson[];
  overQuota: string[];
  today: string;
  canManage: boolean;
  onOpenEmployee: (employeeId: number) => void;
  onOpenRequest: (requestId: number) => void;
  onChanged: () => void;
}

const GROUPS: Array<{ status: CalendarPerson['status']; title: string; dot: string; card: string }> = [
  { status: 'pending', title: 'Pendientes de autorizar', dot: 'bg-amber-500', card: 'border-amber-300 bg-amber-50' },
  { status: 'approved', title: 'Autorizadas', dot: 'bg-emerald-600', card: 'border-emerald-200 bg-emerald-50' },
  { status: 'collective', title: 'Día colectivo', dot: 'bg-sky-500', card: 'border-sky-200 bg-sky-50' },
];

const actionClass = 'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition disabled:opacity-50';

/**
 * Solicitudes del dia elegido en el calendario: pendientes y autorizadas, cada
 * grupo por antiguedad (la mayor primero). RH autoriza o rechaza la solicitud
 * completa desde aqui; el detalle dia por dia sigue en el drawer.
 */
export const DayRequestsPanel = ({ date, day, people, overQuota, today, canManage, onOpenEmployee, onOpenRequest, onChanged }: DayRequestsPanelProps) => {
  const [busy, setBusy] = useState<number | null>(null);
  const [rejecting, setRejecting] = useState<CalendarPerson | null>(null);

  /** Resuelve la solicitud completa; devuelve un mensaje de error o null. */
  const resolveAll = async (person: CalendarPerson, approve: boolean, notes?: string): Promise<string | null> => {
    if (!person.request_id) return 'El día no viene de una solicitud.';
    setBusy(person.request_id);
    try {
      const detail = await getRequest(person.request_id);
      if (approve) {
        const dates = detail.days.filter((item) => item.operation === 'add').map((item) => item.date);
        const ok = await confirmAction(
          'Autorizar solicitud',
          `${person.full_name}: se autoriza la solicitud completa${detail.folio ? ` ${detail.folio}` : ''}, ${dates.length} día(s): ${describeDates(dates)}.`,
          'Autorizar',
          'primary',
        );
        if (!ok) return null;
      }
      const result = await resolveRequest(detail.id, {
        decisions: detail.days.map((item) => ({ date: item.date, operation: item.operation, approve })),
        notes,
        advance: false,
      });
      notifySuccess(result.status === 'approved' ? 'Solicitud autorizada.' : result.status === 'rejected' ? 'Solicitud rechazada.' : 'Solicitud autorizada de forma parcial.');
      result.warnings.forEach((warning) => notifyWarning(warning));
      onChanged();
      return null;
    } catch (err) {
      return getApiErrorMessage(err, approve ? 'No se pudo autorizar la solicitud.' : 'No se pudo rechazar la solicitud.');
    } finally {
      setBusy(null);
    }
  };

  const approve = async (person: CalendarPerson) => {
    const message = await resolveAll(person, true);
    if (message) notifyError(message);
  };

  return (
    <div className={cardClass}>
      <h2 className="text-sm font-bold text-[var(--color-brand-700)]">{date ? fmtDate(date) : 'Elige un día'}</h2>
      {day && dayTooltip(day) ? <p className="mt-1 text-xs text-[var(--unilabor-neutral)]">{dayTooltip(day)}</p> : null}
      {overQuota.length ? <p className="mt-2 rounded-lg bg-rose-50 px-2 py-1 text-xs text-rose-700">Rebasan su cupo: {overQuota.join(', ')}</p> : null}
      {date && people.length === 0 ? <p className="mt-2 text-sm text-[var(--unilabor-neutral)]">Sin solicitudes para este día.</p> : null}
      {date && people.length > 0 ? <p className="mt-1 text-[11px] text-[var(--unilabor-neutral)]">Ordenadas por antigüedad, la mayor primero.</p> : null}

      {GROUPS.map((group) => {
        const list = people.filter((person) => person.status === group.status).sort(bySeniority);
        if (list.length === 0) return null;
        return (
          <section key={group.status} className="mt-3" aria-label={group.title}>
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--unilabor-ink)]">
              <span className={`h-2.5 w-2.5 rounded-full ${group.dot}`} aria-hidden="true" /> {group.title} ({list.length})
            </h3>
            <ul className="mt-1 space-y-1.5">
              {list.map((person) => {
                const working = busy !== null && busy === person.request_id;
                return (
                  <li key={`${person.employee_id}-${person.status}-${person.request_id ?? 0}`} className={`rounded-lg border px-2 py-1.5 ${group.card}`}>
                    <button type="button" className="block w-full text-left hover:underline" title="Abrir la ficha del colaborador" onClick={() => onOpenEmployee(person.employee_id)}>
                      <span className="block text-sm font-semibold">{person.full_name}</span>
                    </button>
                    <p className="text-xs text-[var(--unilabor-neutral)]">{[person.position, person.branch_name].filter(Boolean).join(' · ')}</p>
                    <p className="text-xs">
                      Ingreso {fmtDate(person.hire_date)} · <span className="font-semibold">{seniorityText(person.hire_date, today)}</span>
                      {person.hire_date ? ' de antigüedad' : ''}
                    </p>
                    {person.request_id && group.status !== 'collective' ? (
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {group.status === 'pending' && canManage ? (
                          <>
                            <button
                              type="button"
                              className={`${actionClass} bg-emerald-600 text-white hover:bg-emerald-700`}
                              disabled={busy !== null}
                              title="Autorizar la solicitud completa"
                              onClick={() => void approve(person)}
                            >
                              {working ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Check size={13} aria-hidden="true" />} Autorizar
                            </button>
                            <button
                              type="button"
                              className={`${actionClass} border border-rose-300 bg-white text-rose-700 hover:bg-rose-50`}
                              disabled={busy !== null}
                              title="Rechazar la solicitud completa (pide el motivo)"
                              onClick={() => setRejecting(person)}
                            >
                              <X size={13} aria-hidden="true" /> Rechazar
                            </button>
                          </>
                        ) : null}
                        <button
                          type="button"
                          className={`${iconButtonClass} ml-auto`}
                          aria-label={`Ver la solicitud de ${person.full_name}`}
                          title={`Ver la solicitud${person.folio ? ` ${person.folio}` : ''} día por día`}
                          onClick={() => onOpenRequest(person.request_id!)}
                        >
                          <FileText size={15} />
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {rejecting ? (
        <ReasonModal
          title="Rechazar solicitud"
          description={`${rejecting.full_name}: se rechaza la solicitud completa${rejecting.folio ? ` ${rejecting.folio}` : ''}. El colaborador verá el motivo.`}
          confirmLabel="Rechazar"
          onConfirm={(reason) => resolveAll(rejecting, false, reason)}
          onClose={() => setRejecting(null)}
        />
      ) : null}
    </div>
  );
};
