import type { MyLegalPeriod } from '../../../../types/vacations';
import { thClass } from '../../employees/ui';
import { fmtDate } from '../vacationFormat';

/** Fin del periodo: un dia antes del siguiente aniversario. */
const periodEnd = (start: string): string => {
  const date = new Date(`${start.slice(0, 10)}T12:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};

const num = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/** Periodos anuales de vacaciones: por cada aniversario, dias de ley, tomados, en analisis y disponibles. */
export const LegalPeriodsTable = ({ periods }: { periods: MyLegalPeriod[] }) => {
  const current = periods.filter((period) => !period.expired);
  const total = (pick: (period: MyLegalPeriod) => number) => num(current.reduce((sum, period) => sum + pick(period), 0));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-[rgba(0,65,106,0.08)]">
          <tr>
            <th className={thClass}>Periodo</th>
            <th className={thClass}>Vigencia</th>
            <th className={`${thClass} text-right`} title="Días que la ley te da en ese año, con los ajustes de RH">Por ley</th>
            <th className={`${thClass} text-right`} title="Días ya autorizados y descontados">Ocupados</th>
            <th className={`${thClass} text-right`} title="Días solicitados que RH aún analiza">En espera</th>
            <th className={`${thClass} text-right`}>Disponibles</th>
          </tr>
        </thead>
        <tbody>
          {periods.length === 0 ? (
            <tr>
              <td colSpan={6} className="px-4 py-6 text-center text-sm text-[var(--unilabor-neutral)]">
                Aún no tienes periodos: el primero se genera al cumplir un año de servicio (o RH no ha capturado tu fecha de ingreso).
              </td>
            </tr>
          ) : null}
          {periods.map((period) => (
            <tr key={period.seniority_year} className={`border-b border-[rgba(0,65,106,0.05)] ${period.expired ? 'opacity-50' : ''}`}>
              <td className="whitespace-nowrap px-4 py-2 text-xs font-semibold text-[var(--color-brand-700)]">
                Año {period.seniority_year}
                {period.expired ? <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] font-normal text-slate-600">vencido</span> : null}
              </td>
              <td className="whitespace-nowrap px-4 py-2 text-xs">
                {fmtDate(period.period_start_date)} – {fmtDate(periodEnd(period.period_start_date))}
              </td>
              <td className="px-4 py-2 text-right text-xs">{num(period.days_entitled)}</td>
              <td className="px-4 py-2 text-right text-xs text-emerald-700">{num(period.days_taken)}</td>
              <td className="px-4 py-2 text-right text-xs text-amber-700">{num(period.days_pending)}</td>
              <td className={`px-4 py-2 text-right text-sm font-bold ${period.days_available < 0 ? 'text-rose-700' : 'text-[var(--color-brand-700)]'}`}>
                {num(period.days_available)}
              </td>
            </tr>
          ))}
        </tbody>
        {current.length > 1 ? (
          <tfoot>
            <tr className="font-semibold">
              <td className="px-4 py-2 text-xs" colSpan={2}>Total vigente</td>
              <td className="px-4 py-2 text-right text-xs">{total((p) => p.days_entitled)}</td>
              <td className="px-4 py-2 text-right text-xs text-emerald-700">{total((p) => p.days_taken)}</td>
              <td className="px-4 py-2 text-right text-xs text-amber-700">{total((p) => p.days_pending)}</td>
              <td className="px-4 py-2 text-right text-sm text-[var(--color-brand-700)]">{total((p) => p.days_available)}</td>
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
};
