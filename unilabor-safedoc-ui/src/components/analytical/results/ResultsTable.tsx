import { AlertTriangle, Check, ChevronRight } from 'lucide-react';
import { Fragment, useMemo } from 'react';
import type { SheetItem } from '../../../api/service.api-analytical';
import { RuleChangedBadge, SigmaValue, VerdictBadge } from '../PerformanceParts';
import { monthLabel, ruleText, statusOf } from '../ui/analyticalStyles';
import { attentionRows, isPending } from './attention';
import { AreaHeading } from '../ui/AreaLabel';
import { areaStyle } from '../ui/areaStyles';

interface Props {
  items: SheetItem[];
  onOpen: (id: number) => void;
}

const AttentionCell = ({ item }: { item: SheetItem }) => {
  const rows = attentionRows(item);
  if (!rows.length) return null;
  const pending = rows.filter(isPending).length;
  return pending ? (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-amber-800">
      <AlertTriangle size={14} className="text-amber-500" /> {pending}
      <span className="sr-only"> por atender</span>
    </span>
  ) : (
    <span title="Avisos atendidos">
      <Check size={15} className="text-lime-700" aria-label="Avisos atendidos" />
    </span>
  );
};

/** Lista del mes por área: lo que se decide de un vistazo. El detalle va en la ficha. */
export const ResultsTable = ({ items, onOpen }: Props) => {
  const byArea = useMemo(() => {
    const map = new Map<string, SheetItem[]>();
    for (const item of items) map.set(item.area_name, [...(map.get(item.area_name) ?? []), item]);
    return [...map.entries()];
  }, [items]);
  // La regla del mes se configura a partir del siguiente: se dice una vez, en el encabezado.
  const appliesFrom = items.find((item) => item.control)?.control?.applies_from;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs font-medium text-slate-500">
          <tr className="border-b border-slate-100">
            <th className="px-4 sm:px-5 py-3 font-medium">Analito</th>
            <th className="px-2 py-3 sm:px-3 text-right font-medium">Sigma</th>
            <th className="px-2 py-3 sm:px-3 font-medium sm:pl-10">Dictamen</th>
            <th className="hidden px-3 py-3 font-medium md:table-cell">
              Regla de control{appliesFrom ? ` desde ${monthLabel(appliesFrom)}` : ''}
            </th>
            <th className="px-2 py-3 sm:px-3 font-medium">Avisos</th>
            <th className="hidden w-10 sm:table-cell" aria-hidden />
          </tr>
        </thead>
        <tbody>
          {byArea.map(([area, list]) => (
            <Fragment key={area}>
              <tr>
                <th scope="colgroup" colSpan={6} className={`px-4 py-2 text-left sm:px-5 ${areaStyle(area).tint}`}>
                  <AreaHeading area={area} count={list.length} bare />
                </th>
              </tr>
              {list.map((item) => {
                const p = item.performance;
                return (
                  <tr
                    key={item.branch_analyte_id}
                    data-analyte-row
                    className={`cursor-pointer border-b border-slate-100 transition last:border-0 hover:bg-lime-50/50 ${item.is_active ? '' : 'opacity-60'}`}
                    onClick={() => onOpen(item.branch_analyte_id)}
                  >
                    <td className="px-4 sm:px-5 py-3">
                      <button type="button" className="text-left font-medium text-slate-900">{item.analyte_name}</button>
                    </td>
                    {p ? (
                      <>
                        <td className="px-2 py-3 sm:px-3 text-right"><SigmaValue sigma={p.unified.sigma} /></td>
                        <td className="px-2 py-3 sm:pl-10 sm:pr-3"><VerdictBadge verdict={p.verdict} /></td>
                        <td className="hidden px-3 py-3 text-slate-600 md:table-cell">
                          <span className="inline-flex items-center gap-2 whitespace-nowrap">
                            {ruleText(p.westgard)}
                            {item.control && <RuleChangedBadge control={item.control} />}
                          </span>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-2 py-3 sm:px-3 text-right text-slate-400">—</td>
                        <td className="px-2 py-3 sm:pl-10 sm:pr-3">
                          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${statusOf(item).className}`}>
                            {item.limit || item.no_data ? statusOf(item).label : 'Sin límite vigente'}
                          </span>
                        </td>
                        <td className="hidden px-3 py-3 text-slate-400 md:table-cell">—</td>
                      </>
                    )}
                    <td className="px-2 py-3 sm:px-3"><AttentionCell item={item} /></td>
                    <td className="hidden pr-4 text-slate-300 sm:table-cell"><ChevronRight size={16} aria-hidden /></td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
};
