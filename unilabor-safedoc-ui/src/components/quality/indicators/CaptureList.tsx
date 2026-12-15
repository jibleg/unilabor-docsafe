import type { CaptureItem } from '../../../api/service.api-quality-indicators';
import { qCard, qChip } from '../ui/qualityStyles';
import { IndicatorNumber, LightDot } from './IndicatorParts';
import { FREQUENCY_LABEL, isOverdue, isPending, periodLabel, valueText } from './indicatorFormat';

interface Props {
  items: CaptureItem[];
  selectedId: number;
  onSelect: (item: CaptureItem) => void;
}

const StatusChip = ({ item }: { item: CaptureItem }) => {
  const overdue = item.periods.filter(isOverdue).length;
  const pending = item.periods.filter(isPending).length;
  if (overdue) return <span className={`${qChip} shrink-0 bg-rose-50 text-rose-800`}>{overdue} {overdue === 1 ? 'vencido' : 'vencidos'}</span>;
  if (pending) return <span className={`${qChip} shrink-0 bg-amber-50 text-amber-900`}>{pending} {pending === 1 ? 'pendiente' : 'pendientes'}</span>;
  return null;
};

/** Indicadores de la unidad con su último resultado y lo que falta capturar. */
export const CaptureList = ({ items, selectedId, onSelect }: Props) => (
  <nav aria-label="Indicadores" className={`${qCard} max-h-[260px] overflow-y-auto lg:max-h-none`}>
    <ul className="divide-y divide-slate-100">
      {items.map((item) => {
        const active = item.branch_indicator_id === selectedId;
        const last = item.periods.filter((period) => period.result).at(-1);
        return (
          <li key={item.branch_indicator_id}>
            <button
              type="button"
              aria-current={active || undefined}
              onClick={() => onSelect(item)}
              className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 ${active ? 'bg-teal-50' : 'hover:bg-slate-50'}`}
            >
              <IndicatorNumber value={item.number} active={active} />
              <span className="min-w-0 flex-1">
                <span className={`block text-sm leading-snug ${active ? 'font-semibold text-teal-900' : 'font-medium text-slate-800'}`}>{item.name}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                  {last ? (
                    <span className="inline-flex items-center gap-1.5">
                      <LightDot light={last.light} /> {valueText(item.kind, item.unit, last.result!.value)} · {periodLabel(item.frequency, last.period)}
                    </span>
                  ) : (
                    FREQUENCY_LABEL[item.frequency]
                  )}
                  <StatusChip item={item} />
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  </nav>
);
