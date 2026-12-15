import { CalendarDays, ChartNoAxesColumn, ListChecks, Scale, Sigma, Target, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { DashboardAnalyte } from '../../../api/service.api-analytical';
import { QualityTabs } from '../../quality/ui/QualityTabs';
import { qCard } from '../../quality/ui/qualityStyles';
import { SigmaValue, VerdictBadge } from '../PerformanceParts';
import { AreaTag } from '../ui/AreaLabel';
import { ANALYTICAL } from '../ui/analyticalStyles';
import { ANALYTE_TABS, resolveAnalyteTab, type AnalyteTab } from './analyteTabs';
import { detailMonths, emptyReason, levelOf, type MonthFocus } from './analyteYearModel';
import { LEVEL_COLORS, fixed, monthShort } from './dashboardStyles';
import { GroupDistancePanel, LevelSdPanel } from './LevelSdPanel';
import { MonthChart, type MonthSeries } from './MonthChart';
import { MonthDetailDrawer, type MonthSelection } from './MonthDetailDrawer';

interface Props {
  branchId: number;
  analyte: DashboardAnalyte;
  months: string[];
  /** Pestaña pedida en la URL (`?view=`), sin validar. */
  tab: string | null;
  onSelectTab: (tab: AnalyteTab) => void;
  onOpenFollowups: () => void;
  /** Abre los resultados de ese mes con la ficha del analito abierta. */
  onOpenMonth: (month: string) => void;
  /** Cambió un seguimiento: hay que volver a pedir los datos. */
  onChanged: () => void;
}

/** El unificado resume los niveles: va en tinta neutra para no confundirse con un nivel más. */
const UNIFIED = '#1e293b';

const TAB_LABEL: Record<AnalyteTab, { label: string; icon: LucideIcon }> = {
  sigma: { label: 'Sigma', icon: Sigma },
  bias: { label: 'Sesgo', icon: Scale },
  sd: { label: 'Desviación estándar', icon: ChartNoAxesColumn },
  distance: { label: 'Distancia al grupo', icon: Target },
  table: { label: 'Resumen por mes', icon: CalendarDays },
};
const TABS_ID = 'analytical-analyte';

/** Evolución del año de un analito, una gráfica por pestaña. Cualquier mes, en gráficas o tablas, abre su detalle al lado. */
export const AnalyteYearDetail = ({ branchId, analyte, months: yearMonths, tab, onSelectTab, onOpenFollowups, onOpenMonth, onChanged }: Props) => {
  const [selection, setSelection] = useState<MonthSelection | null>(null);
  const months = detailMonths(analyte, yearMonths);
  const cells = months.map((m) => analyte.months[m] ?? null);
  const evaluated = cells.filter((c) => c !== null).length;
  const followups = cells.reduce((sum, c) => sum + (c?.followups.open ?? 0) + (c?.followups.closed ?? 0), 0);
  const hasBiasLimit = cells.some((c) => c?.allowable_bias);
  /** Sin meses evaluados no hay gráficas: queda solo la tabla, sin pestañas. */
  const active: AnalyteTab = evaluated ? resolveAnalyteTab(tab) : 'table';
  const select = (month: string, focus: MonthFocus) => setSelection({ month, focus });

  const levelSeries = (key: 'sigma' | 'bias', dots: boolean): MonthSeries[] =>
    Array.from({ length: analyte.level_count }, (_, i) => ({
      label: `Nivel ${i + 1}`,
      short: `N${i + 1}`,
      color: LEVEL_COLORS[i] ?? '#64748b',
      dots,
      values: cells.map((c) => levelOf(c, i + 1)?.[key] ?? null),
    }));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
            {analyte.analyte_name} <AreaTag area={analyte.area_name} />
          </h2>
          {evaluated > 0 && (
            <p className="mt-0.5 text-sm text-slate-600">
              {evaluated} {evaluated === 1 ? 'mes evaluado' : 'meses evaluados'}. Toque un mes para ver su detalle.
            </p>
          )}
        </div>
        {followups > 0 && (
          <button type="button" className="inline-flex items-center gap-1.5 text-sm font-medium text-lime-700 hover:underline" onClick={onOpenFollowups}>
            <ListChecks size={15} /> {followups} {followups === 1 ? 'seguimiento' : 'seguimientos'} en el año
          </button>
        )}
      </header>

      {evaluated > 0 && (
        <QualityTabs
          idBase={TABS_ID}
          accent={ANALYTICAL}
          ariaLabel="Gráficas del analito"
          active={active}
          onChange={(key) => onSelectTab(key as AnalyteTab)}
          tabs={ANALYTE_TABS.map((key) => {
            const { label, icon: Icon } = TAB_LABEL[key];
            return { key, label, icon: <Icon size={15} /> };
          })}
        />
      )}

      <div {...(evaluated > 0 && { id: `${TABS_ID}-panel`, role: 'tabpanel', 'aria-labelledby': `${TABS_ID}-tab-${active}`, tabIndex: 0 })} className="rounded-2xl">
        {active === 'sigma' && (
          <section className={`${qCard} p-5`}>
            <MonthChart
              title="Sigma"
              name="Sigma por mes"
              description="Qué tan confiable es el método frente al error permitido. Más alta es mejor. La línea es el valor unificado del mes; los puntos, cada nivel de control."
              unit="σ"
              months={months}
              series={[...levelSeries('sigma', true), { label: 'Unificado', color: UNIFIED, main: true, values: cells.map((c) => c?.sigma ?? null) }]}
              zones={[
                { from: -Infinity, to: 4, tone: 'warn' },
                { from: 6, to: Infinity, tone: 'good' },
              ]}
              marks={[4, 6]}
              include={[3, 6.5]}
              legend={[
                { tone: 'good', label: 'Más de 6: excelente' },
                { tone: 'warn', label: 'Menos de 4: más reglas' },
              ]}
              height={280}
              format={fixed}
              onSelect={(month) => select(month, { chart: 'sigma' })}
            />
          </section>
        )}
        {active === 'bias' && (
          <section className={`${qCard} p-5`}>
            <MonthChart
              title="Sesgo"
              name="Sesgo por nivel"
              description={`Cuánto se aleja la media del laboratorio de la del grupo. Arriba de cero, mide más alto que el grupo; abajo, más bajo. Lo ideal es ${
                hasBiasLimit ? 'quedar cerca de cero y dentro de la franja verde' : 'quedar cerca de cero'
              }.`}
              unit="%"
              months={months}
              series={levelSeries('bias', false)}
              allowed={cells.map((c) => (c?.allowable_bias ? { min: -c.allowable_bias, max: c.allowable_bias } : null))}
              marks={[0]}
              legend={hasBiasLimit ? [{ tone: 'good', label: 'Permitido' }] : []}
              height={280}
              format={fixed}
              onSelect={(month) => select(month, { chart: 'bias' })}
            />
          </section>
        )}
        {active === 'sd' && <LevelSdPanel analyte={analyte} months={months} onSelect={select} />}
        {active === 'distance' && <GroupDistancePanel analyte={analyte} months={months} onSelect={select} />}
        {active === 'table' && (
          <section className={`${qCard} overflow-hidden`}>
            {evaluated > 0 && <h3 className="px-5 pb-2 pt-4 text-sm font-semibold text-slate-900">Resumen por mes</h3>}
            {!months.length ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">Sin meses evaluados en este año.</p>
            ) : (
              <div className="overflow-x-auto overflow-y-hidden">
                <table className="w-full min-w-[620px] text-sm">
                  <thead className="text-xs text-slate-500">
                    <tr className="border-b border-slate-100">
                      <th className="py-2.5 pl-5 pr-3 text-left font-medium">Mes</th>
                      <th className="px-3 py-2.5 text-left font-medium">Dictamen</th>
                      <th className="px-3 py-2.5 text-right font-medium">Sigma</th>
                      <th className="px-3 py-2.5 text-right font-medium">CV %</th>
                      <th className="px-3 py-2.5 text-right font-medium">Sesgo %</th>
                      <th className="px-3 py-2.5 text-right font-medium">ET %</th>
                      <th className="py-2.5 pl-3 pr-5 text-left font-medium">Avisos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {months.map((month, i) => {
                      const c = cells[i];
                      const over = (value: number, limit: number | null | undefined) => (limit && value > limit ? 'font-semibold text-rose-700' : '');
                      return (
                        <tr key={month} className="cursor-pointer" onClick={() => select(month, null)}>
                          <td className="py-2.5 pl-5 pr-3 font-medium text-slate-900">
                            <button type="button" className="hover:underline" title="Ver el detalle del mes">{monthShort(month)}</button>
                          </td>
                          {c ? (
                            <>
                              <td className="px-3 py-2.5"><VerdictBadge verdict={c.verdict} /></td>
                              <td className="px-3 py-2.5 text-right"><SigmaValue sigma={c.sigma} /></td>
                              <td className={`px-3 py-2.5 text-right tabular-nums ${over(c.cv, c.allowable_cv)}`}>{fixed(c.cv)}</td>
                              <td className={`px-3 py-2.5 text-right tabular-nums ${over(c.bias, c.allowable_bias)}`}>{fixed(c.bias)}</td>
                              <td className={`px-3 py-2.5 text-right tabular-nums ${over(c.te, c.allowable_te)}`}>{fixed(c.te)}</td>
                              <td className="py-2.5 pl-3 pr-5">
                                {c.alerts.length ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <TriangleAlert size={14} className="text-amber-500" aria-hidden /> {c.alerts.length}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                            </>
                          ) : (
                            <td colSpan={6} className="px-3 py-2.5 text-slate-500">{emptyReason(analyte, month).title}</td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {evaluated > 0 && (
              <p className="border-t border-slate-100 px-5 py-3 text-xs leading-relaxed text-slate-600">
                Valores unificados de los niveles y dictamen del mes. CV es la variación del método; ET, el error total (sesgo más variación). Un CV, sesgo o ET en rojo rebasa su límite.
              </p>
            )}
          </section>
        )}
      </div>

      <MonthDetailDrawer
        branchId={branchId}
        analyte={analyte}
        selection={selection}
        onClose={() => setSelection(null)}
        onOpenMonth={onOpenMonth}
        onChanged={onChanged}
      />
    </div>
  );
};
