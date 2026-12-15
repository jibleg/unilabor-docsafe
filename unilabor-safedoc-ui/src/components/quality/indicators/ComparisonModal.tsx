import { BarChart3 } from 'lucide-react';
import type { IndicatorBranch } from '../../../api/service.api-quality-indicators';
import { QualityModal } from '../ui/QualityModal';
import { qCard, qGhostButton } from '../ui/qualityStyles';
import { CELL, cellClass, cellText, isMissing, shortValue, unitColor, type ComparisonRow } from './boardModel';
import { IndicatorChart } from './IndicatorChart';
import { EYEBROW, FREQUENCY_LABEL, branchLabel, periodLabel, targetText } from './indicatorFormat';

interface Props {
  row: ComparisonRow;
  branches: IndicatorBranch[];
  year: number;
  onClose: () => void;
}

/** Un indicador, periodo por periodo, en cada unidad que lo mide. Solo consulta. */
export const ComparisonModal = ({ row: { indicator, units }, branches, year, onClose }: Props) => {
  // El color depende del lugar de la unidad en la lista completa: no cambia de un indicador a otro.
  const measured = branches.flatMap((branch, index) => {
    const item = units.get(branch.id);
    return item ? [{ branch, item, color: unitColor(index) }] : [];
  });
  const charted = measured.filter(({ item }) => item.accumulated);
  const cell = 'mx-auto flex h-8 min-w-[60px] max-w-[110px] items-center justify-center rounded-md px-1 text-xs font-medium tabular-nums';

  return (
    <QualityModal
      icon={BarChart3}
      eyebrow={EYEBROW}
      title={`${indicator.number}. ${indicator.name}`}
      subtitle={`${year} · ${FREQUENCY_LABEL[indicator.frequency]}${indicator.unit ? ` · en ${indicator.unit}` : ''}`}
      onClose={onClose}
      closeOnBackdrop
      widthClass="max-w-4xl"
      heightClass="h-[min(860px,92vh)]"
      footer={<button type="button" className={qGhostButton} onClick={onClose}>Cerrar</button>}
    >
      <div className="space-y-6">
        {indicator.periods.length > 1 && charted.length > 0 && (
          <IndicatorChart item={indicator} series={charted.map(({ branch, item, color }) => ({ label: branchLabel(branch.name), color, periods: item.periods }))} />
        )}
        <div className={`${qCard} relative overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left sm:px-5">Periodo</th>
                <th className="hidden px-2 py-2 text-right sm:table-cell">Meta</th>
                {measured.map(({ branch }) => <th key={branch.id} className="px-2 py-2 text-center">{branchLabel(branch.name)}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {indicator.periods.map((period, i) => (
                <tr key={period.period}>
                  <td className="px-3 py-1.5 text-slate-800 sm:px-5">{periodLabel(indicator.frequency, period.period)}</td>
                  <td className="hidden whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-slate-600 sm:table-cell">{targetText(indicator, period.target)}</td>
                  {measured.map(({ branch, item }) => {
                    const own = item.periods[i]!;
                    return (
                      <td key={branch.id} className="px-2 py-1.5">
                        <span className={`${cell} ${cellClass(own)}`} title={cellText(item, own)}>
                          <span aria-hidden>{own.result ? shortValue(item, own.result.value) : isMissing(own) ? '—' : ''}</span>
                          <span className="sr-only">{cellText(item, own)}</span>
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
              {indicator.periods.length > 1 && (
                <tr className="bg-slate-50 font-semibold">
                  <td className="px-3 py-2 text-slate-900 sm:px-5">Acumulado</td>
                  <td className="hidden sm:table-cell" />
                  {measured.map(({ branch, item }) => (
                    <td key={branch.id} className="px-2 py-2">
                      <span className={`${cell} font-semibold ${item.accumulated?.light ? CELL[item.accumulated.light] : 'text-slate-600'}`}>
                        {item.accumulated ? shortValue(item, item.accumulated.value) : 'Sin datos'}
                      </span>
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </QualityModal>
  );
};
