import type { CaptureItem, PeriodItem } from '../../../api/service.api-quality-indicators';
import { SearchableSelect } from '../../SearchableSelect';
import { isOverdue, isPending, periodLabel, valueText } from './indicatorFormat';

interface Props {
  item: CaptureItem;
  selected: string;
  onSelect: (period: string) => void;
}

const statusText = (item: CaptureItem, period: PeriodItem) => {
  if (period.result) return `Capturado: ${valueText(item.kind, item.unit, period.result.value)}`;
  if (isOverdue(period)) return 'Vencido sin capturar';
  if (isPending(period)) return 'Pendiente';
  return period.in_progress ? 'En curso' : 'Por venir';
};

/** Periodo que se captura; los que aún no llegan o no se medían no se ofrecen. */
export const PeriodSelect = ({ item, selected, onSelect }: Props) => {
  const periods = item.periods.filter((period) => period.period === selected || period.state === 'OPEN' || period.state === 'CLOSED' || period.result);
  return (
    <div className="w-full sm:w-[220px]">
      <label htmlFor="indicator-period" className="sr-only">Periodo</label>
      <SearchableSelect
        id="indicator-period"
        tone="quality"
        clearable={false}
        searchPlaceholder="Buscar periodo"
        value={selected}
        options={periods.map((period) => ({ value: period.period, label: periodLabel(item.frequency, period.period), hint: statusText(item, period) }))}
        onChange={onSelect}
      />
    </div>
  );
};
