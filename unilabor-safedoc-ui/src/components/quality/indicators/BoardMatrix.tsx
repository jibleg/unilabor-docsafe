import type { BoardItem } from '../../../api/service.api-quality-indicators';
import { qCard } from '../ui/qualityStyles';
import { CELL, cellClass, cellText, isMissing, shortValue, spanOf } from './boardModel';
import { IndicatorNumber, LightDot } from './IndicatorParts';
import { FREQUENCY_LABEL, numberText, targetText, valueText } from './indicatorFormat';

interface Props {
  items: BoardItem[];
  onOpen: (item: BoardItem) => void;
}

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500';

/** El año de la unidad: un renglón por indicador; un trimestre ocupa tres meses y un año, los doce. */
const WideMatrix = ({ items, onOpen }: Props) => (
  <div className={`${qCard} relative hidden overflow-x-auto xl:block`}>
    <table className="w-full table-fixed text-sm">
      <thead className="border-b border-slate-100 text-xs font-medium text-slate-600">
        <tr>
          <th className="w-[27%] px-4 py-2.5 text-left">Indicador</th>
          <th className="w-[84px] px-2 py-2.5 text-right">Meta</th>
          {MONTHS.map((month) => <th key={month} className="px-0.5 py-2.5 text-center">{month}</th>)}
          <th className="w-[92px] px-3 py-2.5 text-center">Acumulado</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {items.map((item) => (
          <tr key={item.branch_indicator_id} className="cursor-pointer transition hover:bg-teal-50/40" onClick={() => onOpen(item)}>
            <td className="px-4 py-2">
              <button type="button" className={`flex w-full items-center gap-3 rounded-lg text-left ${FOCUS}`}>
                <IndicatorNumber value={item.number} />
                <span className="min-w-0">
                  <span className="block font-medium leading-snug text-slate-900">{item.name}</span>
                  <span className="block text-xs text-slate-500">{item.process} · {FREQUENCY_LABEL[item.frequency]}</span>
                </span>
              </button>
            </td>
            <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-slate-600">{targetText(item, item.periods.at(-1)!.target)}</td>
            {item.periods.map((period) => (
              <td key={period.period} colSpan={spanOf(item)} className="px-0.5 py-2">
                <span className={`flex h-8 items-center justify-center rounded-md text-xs font-medium tabular-nums ${cellClass(period)}`} title={cellText(item, period)}>
                  <span aria-hidden>{period.result ? shortValue(item, period.result.value) : isMissing(period) ? '—' : ''}</span>
                  <span className="sr-only">{cellText(item, period)}</span>
                </span>
              </td>
            ))}
            <td className="px-3 py-2">
              {item.accumulated ? (
                <span
                  className={`flex h-8 items-center justify-center whitespace-nowrap rounded-md text-xs font-semibold tabular-nums ${item.accumulated.light ? CELL[item.accumulated.light] : 'bg-slate-100 text-slate-700'}`}
                  title={`${numberText(item.accumulated.numerator)}${item.accumulated.denominator === null ? '' : ` / ${numberText(item.accumulated.denominator)}`}`}
                >
                  {valueText(item.kind, item.unit, item.accumulated.value)}
                </span>
              ) : (
                <span className="block text-center text-xs text-slate-500">Sin datos</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** En pantallas angostas: el acumulado y una franja con el semáforo de cada periodo. */
const NarrowList = ({ items, onOpen }: Props) => (
  <ul className="grid gap-3 md:grid-cols-2 xl:hidden">
    {items.map((item) => (
      <li key={item.branch_indicator_id}>
        <button type="button" onClick={() => onOpen(item)} className={`${qCard} flex h-full w-full flex-col gap-3 p-4 text-left hover:border-teal-300 ${FOCUS}`}>
          <span className="flex items-start gap-3">
            <IndicatorNumber value={item.number} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium leading-snug text-slate-900">{item.name}</span>
              <span className="block text-xs text-slate-500">{FREQUENCY_LABEL[item.frequency]} · {targetText(item, item.periods.at(-1)!.target)}</span>
            </span>
            <span className="relative flex shrink-0 items-center gap-1.5 text-sm font-semibold tabular-nums text-slate-900">
              {item.accumulated ? <><LightDot light={item.accumulated.light} /> {valueText(item.kind, item.unit, item.accumulated.value)}</> : <span className="text-xs font-normal text-slate-500">Sin datos</span>}
            </span>
          </span>
          <span className="mt-auto flex gap-1" role="img" aria-label={item.periods.filter((period) => period.result).map((period) => cellText(item, period)).join('; ') || 'Sin resultados'}>
            {item.periods.map((period) => <span key={period.period} className={`h-2.5 flex-1 rounded-sm ${cellClass(period)}`} title={cellText(item, period)} />)}
          </span>
        </button>
      </li>
    ))}
  </ul>
);

export const BoardMatrix = (props: Props) => (
  <>
    <WideMatrix {...props} />
    <NarrowList {...props} />
  </>
);
