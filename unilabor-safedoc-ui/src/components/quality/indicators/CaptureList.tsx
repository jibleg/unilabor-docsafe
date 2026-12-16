import type { CaptureItem } from '../../../api/service.api-quality-indicators';
import { qChip } from '../ui/qualityStyles';
import { IndicatorList } from './IndicatorList';
import { isOverdue, isPending } from './indicatorFormat';

interface Props {
  items: CaptureItem[];
  selectedId: number;
  onSelect: (item: CaptureItem) => void;
}

/** Cuántos periodos faltan: en rojo si ya vencieron. El texto va en el título y para lectores de pantalla. */
const MissingCount = ({ item }: { item: CaptureItem }) => {
  const overdue = item.periods.filter(isOverdue).length;
  const count = overdue || item.periods.filter(isPending).length;
  if (!count) return null;
  const label = `${count} ${overdue ? 'vencido' : 'pendiente'}${count === 1 ? '' : 's'}`;
  return (
    <span title={label} className={`${qChip} shrink-0 tabular-nums ${overdue ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900'}`}>
      <span aria-hidden>{count}</span><span className="sr-only">{label}</span>
    </span>
  );
};

/** Indicadores de la unidad con lo que falta capturar. */
export const CaptureList = (props: Props) => <IndicatorList {...props} mark={(item) => <MissingCount item={item} />} />;
