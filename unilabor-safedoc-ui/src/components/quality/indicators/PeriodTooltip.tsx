import type { ReactNode } from 'react';
import type { BoardItem, PeriodItem } from '../../../api/service.api-quality-indicators';
import { isMissing } from './boardModel';
import { LIGHTS, periodLabel, targetText, valueText } from './indicatorFormat';

const TOOLTIP_W = 150;

interface Props {
  item: BoardItem;
  period: PeriodItem;
  /** Centro del periodo y ancho de la gráfica: va a la derecha si cabe. */
  x: number;
  width: number;
  children?: ReactNode;
}

/** Lo que dice un periodo al señalarlo en la gráfica. */
export const PeriodTooltip = ({ item, period, x, width, children }: Props) => (
  <span
    className="pointer-events-none absolute top-0 z-10 block rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-lg"
    style={{ left: x + 12 + TOOLTIP_W < width ? x + 12 : Math.max(x - 12 - TOOLTIP_W, 0), width: TOOLTIP_W }}
  >
    <span className="block font-semibold text-slate-900">{periodLabel(item.frequency, period.period)}</span>
    <span className="mt-0.5 block font-semibold tabular-nums text-slate-900">
      {period.result ? valueText(item.kind, item.unit, period.result.value) : isMissing(period) ? 'Sin captura' : 'Sin dato'}
    </span>
    <span className="block tabular-nums">Meta {targetText(item, period.target)}</span>
    {period.light && <span className="block">{LIGHTS[period.light].label}</span>}
    {children}
  </span>
);
