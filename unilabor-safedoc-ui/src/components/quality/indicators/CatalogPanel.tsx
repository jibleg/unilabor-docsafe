import { Pencil } from 'lucide-react';
import type { CatalogIndicator } from '../../../api/service.api-quality-indicators';
import { qCard, qChip } from '../ui/qualityStyles';
import { IndicatorNumber } from './IndicatorParts';
import { FREQUENCY_LABEL, currentTarget, targetText } from './indicatorFormat';

interface Props {
  indicators: CatalogIndicator[];
  onEdit: (indicator: CatalogIndicator) => void;
}

/** Catálogo: toda la fila abre la ficha. */
export const CatalogPanel = ({ indicators, onEdit }: Props) => {
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return (
    <ul className={`${qCard} divide-y divide-slate-100 overflow-hidden`}>
      {indicators.map((indicator) => (
        <li key={indicator.id}>
          <button
            type="button"
            onClick={() => onEdit(indicator)}
            className="group grid w-full grid-cols-[32px_minmax(0,1fr)_20px] items-center gap-x-3.5 gap-y-1 px-4 py-3 text-left transition hover:bg-teal-50/50 focus-visible:bg-teal-50/60 focus-visible:outline-none lg:grid-cols-[32px_minmax(0,1.6fr)_150px_110px_130px_minmax(0,1fr)_20px]"
          >
            <IndicatorNumber value={indicator.number} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-slate-900" title={indicator.name}>{indicator.name}</span>
              <span className="block truncate text-xs text-slate-500 lg:hidden">
                {FREQUENCY_LABEL[indicator.frequency]} · {targetText(indicator, currentTarget(indicator, month))}
              </span>
              {!indicator.is_active && <span className={`${qChip} bg-slate-100 text-slate-600`}>Inactivo</span>}
            </span>
            <span className="hidden text-sm text-slate-600 lg:block">{indicator.process}</span>
            <span className="hidden text-sm text-slate-600 lg:block">{FREQUENCY_LABEL[indicator.frequency]}</span>
            <span className="hidden text-sm font-semibold tabular-nums text-slate-800 lg:block">{targetText(indicator, currentTarget(indicator, month))}</span>
            <span className="hidden truncate text-sm text-slate-600 lg:block" title={indicator.responsible_label}>{indicator.responsible_label}</span>
            <Pencil size={15} className="text-slate-400 transition group-hover:text-teal-700" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
};
