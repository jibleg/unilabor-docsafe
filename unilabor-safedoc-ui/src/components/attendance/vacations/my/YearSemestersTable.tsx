import { useState } from 'react';
import type { YearSummary } from '../../../../types/vacations';
import { WINDOW_LABELS } from '../vacationFormat';
import { nearbyYears } from './vacationPalette';

/** Encabezado compacto: las 9 columnas caben sin scroll horizontal. */
const thClass = 'px-2 py-3 text-xs font-bold uppercase text-[var(--unilabor-neutral)]';

const num = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/**
 * Vacaciones del año por semestre: antigüedad al inicio del semestre, días que
 * da la ley, cupo, lo que pasó del 1.er semestre, ocupados, en espera y
 * disponibles. Cada año inicia en 0 (lo no usado no pasa al año siguiente).
 */
export const YearSemestersTable = ({ years, currentYear }: { years: YearSummary[]; currentYear: number }) => {
  const [choice, setChoice] = useState<number | null>(null);
  const shownYears = nearbyYears(years, currentYear);
  const selected = shownYears.find((item) => item.year === (choice ?? currentYear)) ?? shownYears[shownYears.length - 1];
  if (!selected) return <p className="text-sm text-[var(--unilabor-neutral)]">Sin vacaciones calculadas todavía.</p>;
  return (
    <div className="space-y-2">
      {shownYears.length > 1 ? (
        <div className="flex flex-wrap gap-1">
          {shownYears.map((item) => (
            <button
              key={item.year}
              type="button"
              onClick={() => setChoice(item.year)}
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold transition ${
                selected.year === item.year ? 'bg-[var(--color-brand-700)] text-white' : 'bg-[color-mix(in_srgb,var(--color-brand-200)_35%,transparent)] text-[var(--color-brand-700)]'
              }`}
            >
              {item.year}
            </button>
          ))}
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[rgba(15,23,42,0.08)]">
            <tr>
              <th className={thClass}>Semestre</th>
              <th className={`${thClass} text-right`} title="Años cumplidos al inicio del semestre">Antig.</th>
              <th className={`${thClass} text-right`} title="Días al año que da la ley con esa antigüedad">Por ley</th>
              <th className={`${thClass} text-right`} title="Días para elegir en el semestre (con ajustes de RH), sin los colectivos">Cupo</th>
              <th className={`${thClass} text-right`} title="Lo que no usaste del 1.er semestre del mismo año">Pasa</th>
              <th className={`${thClass} text-right`} title="Días ya autorizados y descontados">Ocupados</th>
              <th className={`${thClass} text-right`} title="Días colectivos (Semana Santa…) que se te descuentan, aparte del cupo">Colectivos</th>
              <th className={`${thClass} text-right`} title="Días solicitados que RH aún analiza">En espera</th>
              <th className={`${thClass} text-right`}>Disponibles</th>
            </tr>
          </thead>
          <tbody>
            {selected.semesters.map((semester) => (
              <tr key={semester.half} className="border-b border-[rgba(15,23,42,0.05)]">
                <td className="px-2 py-2 text-xs">
                  <span className="whitespace-nowrap font-semibold text-[var(--color-brand-700)]">{semester.half === 1 ? 'Ene–Jun' : 'Jul–Dic'} {selected.year}</span>
                  <span className="block text-[10px] text-[var(--unilabor-neutral)]">
                    {semester.eligible
                      ? semester.projected
                        ? 'Proyección: se fija cuando RH calcula las vacaciones'
                        : `Ventana ${WINDOW_LABELS[semester.window_status ?? 'draft'].toLowerCase()}`
                      : 'Sin vacaciones: aún no cumples un año de servicio'}
                  </span>
                </td>
                <td className="px-2 py-2 text-right text-xs">{semester.seniority_years}</td>
                <td className="px-2 py-2 text-right text-xs">{num(semester.annual_entitlement)}</td>
                <td className="px-2 py-2 text-right text-xs">{num(semester.quota_days + semester.adjustment_days + semester.transfer_days)}</td>
                <td className="px-2 py-2 text-right text-xs">{num(semester.carried_in_days)}</td>
                <td className="px-2 py-2 text-right text-xs text-emerald-700">{num(semester.used_days)}</td>
                <td className="px-2 py-2 text-right text-xs text-violet-700">{num(semester.collective_days)}</td>
                <td className="px-2 py-2 text-right text-xs text-amber-700">{num(semester.pending_days)}</td>
                <td className={`px-2 py-2 text-right text-sm font-bold ${semester.available_days < 0 ? 'text-rose-700' : 'text-[var(--color-brand-700)]'}`}>
                  {num(semester.available_days)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td className="px-2 py-2 text-xs" colSpan={3}>Total {selected.year}</td>
              <td className="px-2 py-2 text-right text-xs">{num(selected.total_days - selected.collective_days)}</td>
              <td />
              <td className="px-2 py-2 text-right text-xs text-emerald-700">{num(selected.used_days)}</td>
              <td className="px-2 py-2 text-right text-xs text-violet-700">{num(selected.collective_days)}</td>
              <td className="px-2 py-2 text-right text-xs text-amber-700">{num(selected.pending_days)}</td>
              <td className="px-2 py-2 text-right text-sm text-[var(--color-brand-700)]">{num(selected.available_days)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-[11px] text-[var(--unilabor-neutral)]">Cada año inicia en 0: los días que no uses en el año no pasan al siguiente.</p>
    </div>
  );
};
