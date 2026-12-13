import { AlertTriangle, CheckCircle2, CircleDashed } from 'lucide-react';
import type { DashboardSummary } from '../../../../types/vacations';
import { cardClass } from '../../employees/ui';
import { KIND_LABELS, WINDOW_LABELS, defaultWorkdaysText, fmtDate } from '../vacationFormat';

interface SummaryTabProps {
  summary: DashboardSummary;
  onOpenEmployee: (employeeId: number) => void;
  onGo: (tab: 'requests' | 'employees' | 'semesters' | 'catalog') => void;
}

const Kpi = ({ label, value, hint, onClick }: { label: string; value: string | number; hint?: string; onClick?: () => void }) => (
  <button type="button" disabled={!onClick} onClick={onClick} className={`${cardClass} text-left ${onClick ? 'hover:ring-2 hover:ring-[var(--color-brand-300)]' : 'cursor-default'}`}>
    <p className="text-xs uppercase text-[var(--unilabor-neutral)]">{label}</p>
    <p className="text-2xl font-bold text-[var(--color-brand-700)]">{value}</p>
    {hint ? <p className="text-[11px] text-[var(--unilabor-neutral)]">{hint}</p> : null}
  </button>
);

const Check = ({ ok, label, hint, onClick }: { ok: boolean | null; label: string; hint: string; onClick?: () => void }) => (
  <button type="button" disabled={!onClick} onClick={onClick} className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[color-mix(in_srgb,var(--color-brand-200)_20%,transparent)] disabled:hover:bg-transparent">
    {ok === null ? (
      <CircleDashed size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
    ) : ok ? (
      <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
    ) : (
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
    )}
    <span>
      <span className="block text-sm font-semibold text-[var(--unilabor-ink)]">{label}</span>
      <span className="block text-xs text-[var(--unilabor-neutral)]">{hint}</span>
    </span>
  </button>
);

/** Panorama general del semestre: hoy, pendientes, cupos, art. 81 y preparacion de datos. */
export const SummaryTab = ({ summary, onOpenEmployee, onGo }: SummaryTabProps) => {
  const { readiness, totals } = summary;
  const pendingKinds = Object.entries(summary.pending_by_kind)
    .map(([kind, count]) => `${KIND_LABELS[kind as keyof typeof KIND_LABELS] ?? kind}: ${count}`)
    .join(' · ');
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi label="De vacaciones hoy" value={summary.on_leave_today.length} hint={`${summary.on_leave_next7} en los próximos 7 días`} />
        <Kpi
          label="Por resolver"
          value={summary.pending_requests}
          hint={summary.pending_requests ? `${pendingKinds}. La más antigua espera ${summary.oldest_pending_days} día(s).` : 'Sin pendientes'}
          onClick={() => onGo('requests')}
        />
        <Kpi label="Cupo del semestre" value={totals.quota} hint={`${totals.eligible} colaboradores con derecho`} />
        <Kpi label="Usado / en análisis" value={`${totals.used} / ${totals.pending}`} hint={`${totals.available} días libres`} />
        <Kpi label="Sin solicitud" value={summary.without_request} hint="Con derecho y sin enviar su REH-REG-016" onClick={() => onGo('employees')} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className={cardClass}>
          <h2 className="mb-2 text-sm font-bold text-[var(--color-brand-700)]">Preparación del semestre</h2>
          <Check
            ok={readiness.without_hire_date === 0}
            label="Fechas de ingreso"
            hint={readiness.without_hire_date ? `${readiness.without_hire_date} de ${readiness.active_employees} sin fecha: sin ella no hay derecho ni antigüedad.` : 'Todos tienen fecha de ingreso.'}
            onClick={() => onGo('employees')}
          />
          <Check
            ok={readiness.without_primary_position === 0}
            label="Puesto principal"
            hint={
              readiness.without_primary_position
                ? `${readiness.without_primary_position} sin puesto principal: no se revisa que coincidan con otra persona del mismo puesto.`
                : 'Todos tienen puesto principal.'
            }
            onClick={() => onGo('employees')}
          />
          <Check
            ok={readiness.without_schedule === 0}
            label="Turnos asignados"
            hint={readiness.without_schedule ? `${readiness.without_schedule} sin turno en el semestre: se supone ${defaultWorkdaysText(readiness.default_workdays)}.` : 'Todos tienen turno.'}
            onClick={() => onGo('employees')}
          />
          <Check ok={readiness.holidays_in_semester > 0} label="Festivos de ley" hint={`${readiness.holidays_in_semester} festivo(s) cargados en el semestre.`} />
          <Check
            ok={readiness.collective_days === 0 ? null : readiness.collective_applied}
            label="Días colectivos"
            hint={readiness.collective_days ? `${readiness.collective_days} día(s) en el catálogo; ${readiness.collective_applied ? 'ya aplicados.' : 'falta aplicarlos.'}` : 'Sin días colectivos en el catálogo.'}
            onClick={() => onGo('semesters')}
          />
          <Check ok={readiness.window_status !== 'draft'} label="Ventana de solicitud" hint={WINDOW_LABELS[readiness.window_status]} onClick={() => onGo('semesters')} />
          <Check ok={readiness.calendar_signed} label="REH-REG-014 firmado" hint={readiness.calendar_signed ? 'Calendarización autorizada por el Director.' : 'Pendiente.'} onClick={() => onGo('semesters')} />
        </div>

        <div className={cardClass}>
          <h2 className="mb-2 text-sm font-bold text-[var(--color-brand-700)]">De vacaciones hoy</h2>
          {summary.on_leave_today.length === 0 ? <p className="text-sm text-[var(--unilabor-neutral)]">Nadie.</p> : null}
          <ul className="space-y-1">
            {summary.on_leave_today.map((person) => (
              <li key={`${person.employee_id}-${person.start_date}`}>
                <button type="button" className="w-full rounded-lg px-2 py-1 text-left hover:bg-[color-mix(in_srgb,var(--color-brand-200)_20%,transparent)]" onClick={() => onOpenEmployee(person.employee_id)}>
                  <span className="block text-sm font-semibold">{person.full_name}</span>
                  <span className="block text-xs text-[var(--unilabor-neutral)]">
                    {fmtDate(person.start_date)} al {fmtDate(person.end_date)} · {person.branch_name ?? 'Sin sucursal'}
                    {person.type === 'company_rest' ? ' · descanso concedido' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className={cardClass}>
          <h2 className="mb-1 text-sm font-bold text-[var(--color-brand-700)]">Art. 81: más de 6 meses sin disfrutar</h2>
          <p className="mb-2 text-[11px] text-[var(--unilabor-neutral)]">Periodos cuyo aniversario pasó hace más de seis meses y aún tienen días.</p>
          {summary.art81_overdue.length === 0 ? <p className="text-sm text-[var(--unilabor-neutral)]">Ninguno.</p> : null}
          <ul className="max-h-48 space-y-1 overflow-y-auto">
            {summary.art81_overdue.map((row) => (
              <li key={`${row.employee_id}-${row.anniversary}`}>
                <button type="button" className="w-full rounded-lg px-2 py-1 text-left text-xs hover:bg-[color-mix(in_srgb,var(--color-brand-200)_20%,transparent)]" onClick={() => onOpenEmployee(row.employee_id)}>
                  <span className="font-semibold">{row.full_name}</span> · aniversario {fmtDate(row.anniversary)} · {row.pending_days} día(s)
                </button>
              </li>
            ))}
          </ul>
          <h2 className="mb-1 mt-3 text-sm font-bold text-[var(--color-brand-700)]">Días sin programar</h2>
          <p className="mb-2 text-[11px] text-[var(--unilabor-neutral)]">Con derecho y días del cupo sin programar: al cerrar la ventana RH les asigna las fechas.</p>
          {summary.unscheduled.length === 0 ? <p className="text-sm text-[var(--unilabor-neutral)]">Nadie.</p> : null}
          <ul className="max-h-48 space-y-1 overflow-y-auto">
            {summary.unscheduled.map((row) => (
              <li key={row.employee_id}>
                <button type="button" className="w-full rounded-lg px-2 py-1 text-left text-xs hover:bg-[color-mix(in_srgb,var(--color-brand-200)_20%,transparent)]" onClick={() => onOpenEmployee(row.employee_id)}>
                  <span className="font-semibold">{row.full_name}</span> · {row.available_days} día(s) libres{row.has_request ? '' : ' · sin solicitud'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
