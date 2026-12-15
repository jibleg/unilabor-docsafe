import type { CaptureItem, PeriodItem } from '../../../api/service.api-quality-indicators';
import { LightDot } from './IndicatorParts';
import { LIGHTS, isOverdue, isPending, numberText, periodLabel, targetText, valueText } from './indicatorFormat';

interface Props {
  item: CaptureItem;
  selected?: string;
  /** Sin él, la tabla es solo de consulta. */
  onSelect?: (period: string) => void;
}

const emptyText = (period: PeriodItem) => {
  if (isOverdue(period)) return <span className="text-rose-800">Vencido sin capturar</span>;
  if (isPending(period)) return <span className="text-amber-800">Pendiente</span>;
  if (period.in_progress) return 'En curso';
  return period.state === 'BEFORE_START' ? 'No se medía' : 'Por venir';
};

/** El año del indicador, como en su ficha; cada renglón abre el periodo arriba. */
export const PeriodTable = ({ item, selected, onSelect }: Props) => (
  <div className="relative overflow-x-auto">
    <table className="w-full text-sm sm:min-w-[520px]">
      <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs font-medium text-slate-600">
        <tr>
          <th className="px-3 py-2 sm:px-5">Periodo</th>
          <th className="hidden px-2 py-2 text-right sm:px-3 sm:table-cell">Numerador</th>
          {item.kind !== 'COUNT' && <th className="hidden px-2 py-2 text-right sm:px-3 sm:table-cell">Denominador</th>}
          <th className="px-2 py-2 text-right sm:px-3">Resultado</th>
          <th className="px-2 py-2 text-right sm:px-3">Meta</th>
          <th className="px-3 py-2 sm:px-5">Estado</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {item.periods.map((period) => {
          const { result } = period;
          const active = period.period === selected;
          return (
            <tr
              key={period.period}
              onClick={() => onSelect?.(period.period)}
              className={active ? 'cursor-pointer bg-teal-50' : onSelect ? 'cursor-pointer transition hover:bg-slate-50' : ''}
            >
              <td className="px-3 py-2 sm:px-5">
                {onSelect ? (
                  <button type="button" aria-pressed={active} className={`rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${active ? 'font-semibold text-teal-900' : 'text-slate-800'}`}>
                    {periodLabel(item.frequency, period.period)}
                  </button>
                ) : (
                  <span className="text-slate-800">{periodLabel(item.frequency, period.period)}</span>
                )}
              </td>
              <td className="hidden px-2 py-2 text-right sm:px-3 tabular-nums text-slate-700 sm:table-cell">{result ? numberText(result.numerator) : '—'}</td>
              {item.kind !== 'COUNT' && (
                <td className="hidden px-2 py-2 text-right sm:px-3 tabular-nums text-slate-700 sm:table-cell">{result?.denominator !== null && result ? numberText(result.denominator) : '—'}</td>
              )}
              <td className="px-2 py-2 text-right sm:px-3 font-semibold tabular-nums text-slate-900">{result ? valueText(item.kind, item.unit, result.value) : '—'}</td>
              <td className="whitespace-nowrap px-2 py-2 text-right sm:px-3 tabular-nums text-slate-600">{targetText(item, period.target)}</td>
              <td className="px-3 py-2 sm:px-5 text-slate-600">
                {result ? (
                  <span className="inline-flex items-center gap-2" title={result.notes ?? undefined}>
                    <LightDot light={period.light} /> {period.light ? LIGHTS[period.light].label : 'Sin evaluar'}
                  </span>
                ) : (
                  emptyText(period)
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
