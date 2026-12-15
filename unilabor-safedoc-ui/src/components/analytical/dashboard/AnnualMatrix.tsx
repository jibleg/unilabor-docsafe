import { CheckCircle2, CircleDashed, PenLine } from 'lucide-react';
import type { AnnualDashboard, DashboardMonth } from '../../../api/service.api-analytical';
import { METRIC_LEGEND, metricClass, metricValue, monthShort, type DashboardMetric } from './dashboardStyles';
import { AreaHeading } from '../ui/AreaLabel';
import { areaStyle } from '../ui/areaStyles';

interface Props {
  data: AnnualDashboard;
  metric: DashboardMetric;
  selectedId: number | null;
  onSelect: (branchAnalyteId: number) => void;
}

const ClosureMark = ({ month }: { month: DashboardMonth }) => {
  if (!month.captured || !month.closures.length) return <span className="text-slate-300">—</span>;
  const closed = month.closures.filter((c) => c.status === 'CLOSED').length;
  const signing = month.closures.some((c) => c.status === 'SIGNING');
  const title = month.closures.map((c) => `${c.area_name}: ${c.status === 'CLOSED' ? 'cerrado' : c.status === 'SIGNING' ? 'en firma' : 'sin firmas'}`).join('\n');
  const icon =
    closed === month.closures.length ? (
      <CheckCircle2 size={14} className="text-lime-600" />
    ) : signing || closed ? (
      <PenLine size={14} className="text-amber-500" />
    ) : (
      <CircleDashed size={14} className="text-slate-300" />
    );
  return (
    <span className="inline-flex justify-center" title={title} aria-label={title}>
      {icon}
    </span>
  );
};

/** Matriz analito x mes con la metrica elegida, coloreada por su criterio. */
export const AnnualMatrix = ({ data, metric, selectedId, onSelect }: Props) => {
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-separate border-spacing-0 text-sm">
          <thead className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
            <tr>
              <th className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left">Analito</th>
              {data.months.map((m) => (
                <th key={m} className="w-[6.5%] px-1 py-2.5 text-center">{monthShort(m)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.analytes.map((analyte, index) => {
              const showArea = index === 0 || analyte.area_name !== data.analytes[index - 1]!.area_name;
              const selected = analyte.branch_analyte_id === selectedId;
              return [
                showArea && (
                  <tr key={`area-${analyte.area_name}`}>
                    <td colSpan={data.months.length + 1} className={`px-4 py-2 ${areaStyle(analyte.area_name).tint}`}>
                      <AreaHeading area={analyte.area_name} count={data.analytes.filter((a) => a.area_name === analyte.area_name).length} bare />
                    </td>
                  </tr>
                ),
                <tr
                  key={analyte.branch_analyte_id}
                  className={`cursor-pointer transition ${selected ? 'bg-lime-50/70' : 'hover:bg-slate-50/70'}`}
                  onClick={() => onSelect(analyte.branch_analyte_id)}
                  aria-selected={selected}
                >
                  <td className={`sticky left-0 z-10 border-b border-slate-100 px-4 py-1.5 ${selected ? 'bg-lime-50' : 'bg-white'}`}>
                    <span className={`font-medium ${selected ? 'text-lime-800' : 'text-slate-800'}`}>{analyte.analyte_name}</span>
                    {!analyte.is_active && <span className="ml-1.5 text-[10px] text-slate-400">(baja)</span>}
                  </td>
                  {data.months.map((month) => {
                    const cell = analyte.months[month];
                    const partial = analyte.partial_months.includes(month);
                    const noData = analyte.no_data_months[month];
                    return (
                      <td key={month} className="border-b border-slate-100 px-0.5 py-1 text-center">
                        {cell ? (
                          <span
                            className={`relative block rounded-md px-1 py-1 text-xs font-semibold tabular-nums ${metricClass(cell, metric)}`}
                            title={`${cell.sigma_label} · ${cell.westgard}${cell.alerts.length ? `\n${cell.alerts.join('\n')}` : ''}`}
                          >
                            {metricValue(cell, metric)}
                            {cell.verdict === 'R' && <span className="absolute right-0.5 top-0 text-[9px] font-bold text-rose-700">R</span>}
                            {cell.alerts.length > 0 && <span className="absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-amber-500" />}
                          </span>
                        ) : noData ? (
                          <span
                            className="block rounded-md bg-sky-50 px-1 py-1 text-[10px] font-semibold text-sky-800"
                            title={`Sin datos — ${noData.reason_label}: ${noData.explanation}`}
                          >
                            S/D
                          </span>
                        ) : partial ? (
                          <span className="text-[10px] italic text-slate-400">incomp.</span>
                        ) : (
                          <span className="text-slate-200">·</span>
                        )}
                      </td>
                    );
                  })}
                </tr>,
              ];
            })}
          </tbody>
          <tfoot className="text-xs text-slate-500">
            <tr>
              <td className="sticky left-0 bg-white px-4 py-2 font-medium">Aceptables</td>
              {data.by_month.map((m) => (
                <td key={m.month} className="px-1 py-2 text-center tabular-nums">
                  {m.evaluated ? (
                    <span className={m.rejected ? 'font-semibold text-rose-700' : 'text-slate-600'}>
                      {m.acceptable}/{m.evaluated}
                    </span>
                  ) : (
                    <span className="text-slate-300">—</span>
                  )}
                </td>
              ))}
            </tr>
            <tr>
              <td className="sticky left-0 bg-white px-4 py-2 font-medium">Registro firmado</td>
              {data.by_month.map((m) => (
                <td key={m.month} className="px-1 py-2 text-center">
                  <ClosureMark month={m} />
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-4 pb-4 text-[11px] text-slate-500">
        {METRIC_LEGEND[metric].map((item) => (
          <span key={item.label} className={`rounded-md px-2 py-0.5 font-medium ${item.className}`}>{item.label}</span>
        ))}
        <span className="ml-2 inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> con alertas</span>
        <span className="inline-flex items-center gap-1"><span className="font-bold text-rose-700">R</span> no aceptable</span>
      </div>
    </div>
  );
};
