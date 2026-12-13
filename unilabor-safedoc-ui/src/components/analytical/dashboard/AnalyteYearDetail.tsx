import { ListChecks } from 'lucide-react';
import type { DashboardAnalyte } from '../../../api/service.api-analytical';
import { qCard } from '../../quality/ui/qualityStyles';
import { LevelSdPanel } from './LevelSdPanel';
import { TrendLineChart, type ChartSeries } from './TrendLineChart';
import { LEVEL_COLORS, SIGMA_CLASS, fixed, monthShort } from './dashboardStyles';

interface Props {
  analyte: DashboardAnalyte;
  months: string[];
  onOpenFollowups: () => void;
}

const UNIFIED = '#4d7c0f';

/** Evolucion del año de un analito: sigma y sesgo por mes con sus niveles. */
export const AnalyteYearDetail = ({ analyte, months: yearMonths, onOpenFollowups }: Props) => {
  // Las graficas van del primer al ultimo mes evaluado: los meses vacios de los extremos solo estorban.
  const withData = yearMonths.filter((m) => analyte.months[m]);
  const months = withData.length
    ? yearMonths.slice(yearMonths.indexOf(withData[0]!), yearMonths.indexOf(withData[withData.length - 1]!) + 1)
    : yearMonths;
  const cells = months.map((m) => analyte.months[m] ?? null);
  const levels = Array.from({ length: analyte.level_count }, (_, i) => i + 1);
  const levelSeries = (pick: (sigma: number, bias: number) => number): ChartSeries[] =>
    levels.map((level, i) => ({
      label: `N${level}`,
      color: LEVEL_COLORS[i] ?? '#64748b',
      dashed: true,
      values: cells.map((c) => {
        const l = c?.levels.find((x) => x.level === level);
        return l ? pick(l.sigma, l.bias) : null;
      }),
    }));
  const followups = cells.reduce((sum, c) => sum + (c?.followups.open ?? 0) + (c?.followups.closed ?? 0), 0);
  const evaluated = cells.filter(Boolean);

  return (
    <section className={`${qCard} space-y-5 p-5`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{analyte.analyte_name}</h2>
          <p className="text-xs text-slate-500">
            {analyte.area_name}
            {analyte.measurement_unit ? ` · ${analyte.measurement_unit}` : ''} · {evaluated.length} mes(es) evaluado(s)
          </p>
        </div>
        {followups > 0 && (
          <button type="button" className="inline-flex items-center gap-1.5 text-xs font-medium text-lime-700 hover:underline" onClick={onOpenFollowups}>
            <ListChecks size={14} /> {followups} seguimiento(s) en el año
          </button>
        )}
      </header>

      {!evaluated.length ? (
        <p className="py-6 text-center text-sm text-slate-500">Sin meses evaluados en este año.</p>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <TrendLineChart
              title="Sigma por mes"
              months={months}
              series={[{ label: 'Unificado', color: UNIFIED, strong: true, values: cells.map((c) => c?.sigma ?? null) }, ...levelSeries((s) => s)]}
              references={[
                { value: 4, label: 'σ 4', color: '#e11d48' },
                { value: 6, label: 'σ 6', color: '#059669' },
              ]}
            />
            <TrendLineChart
              title="Sesgo % por nivel"
              months={months}
              series={levelSeries((_s, b) => b)}
              references={[{ value: 0, label: '0', color: '#94a3b8' }]}
              band={cells.map((c) => (c?.allowable_bias ? { min: -c.allowable_bias, max: c.allowable_bias } : null))}
            />
          </div>
          <p className="-mt-2 text-[11px] text-slate-400">La franja verde del sesgo es el permitido de cada mes (±). El unificado del sesgo no lleva signo, por eso se grafica por nivel.</p>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-xs">
              <thead className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="px-2 py-2 text-left">Mes</th>
                  <th className="px-2 py-2 text-right">CV u %</th>
                  <th className="px-2 py-2 text-right">Sesgo u %</th>
                  <th className="px-2 py-2 text-right">IET</th>
                  <th className="px-2 py-2 text-left">Sigma</th>
                  <th className="px-2 py-2 text-left">Reglas</th>
                  <th className="px-2 py-2 text-left">Alertas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {months.map((month, i) => {
                  const c = cells[i];
                  if (!c) return null;
                  return (
                    <tr key={month}>
                      <td className="px-2 py-1.5 font-medium text-slate-700">{monthShort(month)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{fixed(c.cv)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{fixed(c.bias)}</td>
                      <td className={`px-2 py-1.5 text-right tabular-nums ${c.te_index > 1 ? 'font-semibold text-rose-700' : ''}`}>{fixed(c.te_index)}</td>
                      <td className="px-2 py-1.5">
                        <span className={`rounded-md px-1.5 py-0.5 font-semibold tabular-nums ${SIGMA_CLASS[c.sigma_label]}`}>
                          {fixed(c.sigma)} · {c.sigma_label}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-slate-600">{c.westgard}</td>
                      <td className="max-w-[260px] px-2 py-1.5 text-slate-500">
                        <span className="line-clamp-2" title={c.alerts.join('\n')}>{c.alerts.join(' · ') || '—'}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-100 pt-5">
            <LevelSdPanel analyte={analyte} months={months} />
          </div>
        </>
      )}
    </section>
  );
};
