import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getMyCalendar } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { MyCalendar, Semester, VacationIncident } from '../../../../types/vacations';
import { SemesterButtonGroup } from '../board/SemesterButtonGroup';
import { SemesterCalendar } from '../SemesterCalendar';
import { authorizedPeriods, type AuthorizedMoment, type AuthorizedPeriod } from './authorizedDays';
import { fmtDays } from './useCountUp';

interface AuthorizedDaysPanelProps {
  incidents: VacationIncident[];
  semesters: Semester[];
  /** Semestre que se muestra al abrir. */
  initialSemesterId: number | null;
  today: string;
}

const TYPE: Record<AuthorizedPeriod['type'], { label: string; dot: string }> = {
  vacation: { label: 'Vacaciones', dot: 'bg-emerald-500' },
  collective: { label: 'Día colectivo', dot: 'bg-sky-500' },
  rest: { label: 'Descanso concedido (no descuenta)', dot: 'bg-sky-500' },
};

const MOMENT: Record<AuthorizedMoment, { label: string; className: string }> = {
  current: { label: 'En curso', className: 'bg-amber-100 text-amber-800' },
  upcoming: { label: 'Por venir', className: 'bg-emerald-100 text-emerald-800' },
  past: { label: 'Disfrutado', className: 'bg-slate-100 text-slate-600' },
};

/** Consulta de los días autorizados: lista de periodos y calendario del semestre, sin acciones. */
export const AuthorizedDaysPanel = ({ incidents, semesters, initialSemesterId, today }: AuthorizedDaysPanelProps) => {
  const [choice, setChoice] = useState<number | null>(null);
  const [calendar, setCalendar] = useState<MyCalendar | null>(null);
  const [error, setError] = useState('');
  const semesterId = choice ?? initialSemesterId ?? semesters[0]?.id ?? null;
  const periods = useMemo(() => authorizedPeriods(incidents, today), [incidents, today]);

  // `incidents` cambia al recargar la página: el calendario se vuelve a pedir con ella.
  useEffect(() => {
    if (!semesterId) return;
    let active = true;
    getMyCalendar(semesterId)
      .then((data) => {
        if (!active) return;
        setCalendar(data);
        setError('');
      })
      .catch((err) => active && setError(getApiErrorMessage(err, 'No se pudo cargar el calendario.')));
    return () => {
      active = false;
    };
  }, [semesterId, incidents]);

  const shown = calendar?.semester.id === semesterId ? calendar : null;
  const approved = useMemo(() => new Set(shown?.approved ?? []), [shown]);
  const collective = useMemo(() => new Set(shown?.collective ?? []), [shown]);
  const pending = useMemo(() => new Set(shown?.pending ?? []), [shown]);

  return (
    <div className="grid gap-5 xl:grid-cols-[340px_1fr]">
      {periods.length === 0 ? (
        <p className="text-sm text-[var(--unilabor-neutral)]">Aún no tienes días autorizados.</p>
      ) : (
        <ul className="max-h-[34rem] space-y-2 overflow-y-auto pr-1" aria-label="Periodos autorizados">
          {periods.map((period) => (
            <li key={period.id} className={`rounded-xl border border-[rgba(15,23,42,0.1)] px-3 py-2 ${period.moment === 'past' ? 'opacity-70' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-[var(--unilabor-ink)]">{period.dates}</p>
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${MOMENT[period.moment].className}`}>
                  {MOMENT[period.moment].label}
                </span>
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[var(--unilabor-neutral)]">
                <span className={`h-2 w-2 rounded-full ${TYPE[period.type].dot}`} aria-hidden="true" />
                {TYPE[period.type].label} · {fmtDays(period.days)} {period.days === 1 ? 'día laborable' : 'días laborables'}
                {period.folio ? <span className="font-mono">· {period.folio}</span> : null}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="min-w-0 space-y-3">
        {semesters.length > 1 ? <SemesterButtonGroup semesters={semesters} value={semesterId} onChange={setChoice} /> : null}
        {error ? <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p> : null}
        {shown ? (
          <SemesterCalendar days={shown.days} approved={approved} collective={collective} pending={pending} />
        ) : semesterId && !error ? (
          <p className="flex items-center gap-2 text-xs text-[var(--unilabor-neutral)]">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Cargando calendario…
          </p>
        ) : null}
      </div>
    </div>
  );
};
