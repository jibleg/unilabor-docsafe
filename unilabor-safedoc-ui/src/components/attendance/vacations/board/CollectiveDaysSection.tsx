import type { CollectiveOutcome, EmployeeCollectiveYear, YearSummary } from '../../../../types/vacations';
import { fmtDate } from '../vacationFormat';

interface CollectiveDaysSectionProps {
  collective: EmployeeCollectiveYear[];
  years: YearSummary[];
}

const OUTCOME: Record<CollectiveOutcome, { label: string; className: string; title: string }> = {
  deducts: { label: 'Descuenta', className: 'bg-amber-100 text-amber-800', title: 'Se registra como vacaciones: se resta de su total del año.' },
  granted: { label: 'Sin descontar · DG', className: 'bg-emerald-100 text-emerald-800', title: 'Descanso concedido por la Dirección General: no se resta.' },
  no_seniority: { label: 'Descanso concedido', className: 'bg-slate-100 text-slate-700', title: 'Aún no cumple un año de servicio en esa fecha: no se resta.' },
  not_working: { label: 'No labora', className: 'bg-slate-100 text-slate-500', title: 'Ese día no le toca trabajar según su turno: no se resta.' },
};

const weekday = (date: string): string =>
  new Date(`${date}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '');

/**
 * Días colectivos del año en la ficha (Semana Santa, 24 y 31 de diciembre):
 * cuáles descuentan de las vacaciones del colaborador y cuántos de su total.
 */
export const CollectiveDaysSection = ({ collective, years }: CollectiveDaysSectionProps) => {
  const withDays = collective.filter((item) => item.days.length > 0);
  if (withDays.length === 0) return null;
  return (
    <section>
      <h3 className="mb-1 text-xs font-bold uppercase text-[var(--color-brand-700)]">Días colectivos</h3>
      {withDays.map((item) => {
        const total = years.find((year) => year.year === item.year)?.total_days;
        const pending = item.pending_by_half[1] + item.pending_by_half[2];
        return (
          <div key={item.year} className="mb-2">
            <p className="text-xs">
              <b>{item.year}:</b>{' '}
              {item.deducted_days > 0 ? (
                <>
                  descuentan <b className="text-amber-800">{item.deducted_days} día(s)</b> de sus vacaciones
                  {total !== undefined ? <> (de su total de <b>{total}</b> en el año, le quedan {Math.round((total - item.deducted_days) * 10) / 10} para elegir)</> : null}
                </>
              ) : (
                'ningún día colectivo descuenta de sus vacaciones'
              )}
              {pending > 0 ? (
                <span className="text-[var(--unilabor-neutral)]"> · {pending} aún sin aplicar (RH: Semestres → «Aplicar días colectivos»)</span>
              ) : null}
            </p>
            <ul className="mt-1 space-y-0.5 text-[11px]">
              {item.days.map((day) => {
                const outcome = OUTCOME[day.outcome];
                return (
                  <li key={day.date} className="flex flex-wrap items-center gap-1">
                    <span className="w-28">{weekday(day.date)} {fmtDate(day.date)}</span>
                    <span className="min-w-28">{day.label}</span>
                    <span className={`rounded-full px-1.5 py-px text-[10px] font-semibold ${outcome.className}`} title={outcome.title}>{outcome.label}</span>
                    {day.outcome !== 'not_working' ? (
                      <span className="text-[10px] text-[var(--unilabor-neutral)]">{day.applied ? 'registrado' : 'por aplicar'}</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
};
