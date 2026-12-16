import { useState } from 'react';
import type { BoardItem } from '../../../api/service.api-quality-indicators';
import { useElementWidth } from '../../../hooks/useElementWidth';
import { HALO, LABEL_SLOT, cellText, fillOf, gapText, goalGap, shortValue } from './boardModel';
import { LIGHTS, numberText, periodLabel } from './indicatorFormat';
import { PeriodTooltip } from './PeriodTooltip';

const H = 300;
const FONT = 13;
const PAD = { top: 44, right: 10, bottom: 70, left: 42 };
/** Parte mínima de cada lado de la meta, para que siempre se vean los dos. */
const MIN_SIDE = 0.2;
const MIN_BAR = 4;

/**
 * Distancia de cada periodo a su meta: hacia arriba si es mejor y hacia abajo si es peor,
 * igual para las metas que son un mínimo y las que son un máximo.
 */
export const GapChart = ({ item }: { item: BoardItem }) => {
  const { ref, width: W } = useElementWidth();
  const [active, setActive] = useState<number | null>(null);
  const { periods } = item;
  const gaps = periods.map((period) => goalGap(item, period));
  const known = gaps.filter((gap): gap is number => gap !== null);
  const best = Math.max(...known, 0);
  const worst = Math.max(...known.map((gap) => -gap), 0);
  const range = best + worst || 1;
  const up = Math.max(best, range * MIN_SIDE);
  const down = Math.max(worst, range * MIN_SIDE);
  const bottom = H - PAD.bottom;
  const perUnit = (bottom - PAD.top) / (up + down);
  const goalY = PAD.top + up * perUnit;
  const slot = Math.max(W - PAD.left - PAD.right, 1) / periods.length;
  const x = (i: number) => PAD.left + slot * (i + 0.5);
  const barW = Math.min(slot * 0.6, 88);
  const last = gaps.findLastIndex((gap) => gap !== null);
  const targets = new Set(periods.filter((_, i) => gaps[i] !== null).map((period) => period.target));
  const columns = item.frequency !== 'MONTHLY';

  const bar = (i: number, gap: number) => {
    const h = Math.max(Math.abs(gap) * perUnit, MIN_BAR);
    const sign = gap < 0 ? 1 : -1;
    const r = Math.min(4, h);
    const left = x(i) - barW / 2;
    return (
      <path
        d={`M${left},${goalY}v${sign * (h - r)}q0,${sign * r} ${r},${sign * r}h${barW - 2 * r}q${r},0 ${r},${-sign * r}v${-sign * (h - r)}Z`}
        fill={fillOf(periods[i]!.light)}
        opacity={active === null || active === i ? 1 : 0.6}
      />
    );
  };
  const labelY = (gap: number) => (gap < 0 ? goalY + Math.max(-gap * perUnit, MIN_BAR) + 16 : goalY - Math.max(gap * perUnit, MIN_BAR) - 7);

  return (
    <span ref={ref} className="relative block" style={{ height: H }} role="img" aria-label={periods.filter((period) => period.result).map((period) => cellText(item, period)).join('; ')} onMouseLeave={() => setActive(null)}>
      <svg width={W} height={H} className="absolute inset-0" aria-hidden>
        <rect x={PAD.left} y={PAD.top - 22} width={Math.max(W - PAD.left - PAD.right, 0)} height={goalY - PAD.top + 22} fill="#ecfdf5" />
        <rect x={PAD.left} y={goalY} width={Math.max(W - PAD.left - PAD.right, 0)} height={bottom + 22 - goalY} fill="#fff1f2" />
        <text x={PAD.left} y={13} fontSize={FONT} fontWeight="500" fill="#065f46">↑ Mejor que la meta</text>
        <text x={PAD.left} y={bottom + 39} fontSize={FONT} fontWeight="500" fill="#9f1239">↓ Peor que la meta</text>
        {gaps.map((gap, i) => gap !== null && <g key={periods[i]!.period}>{bar(i, gap)}</g>)}
        <line x1={PAD.left} x2={W - PAD.right} y1={goalY} y2={goalY} stroke="#334155" strokeWidth="2" />
        <text x={PAD.left - 6} y={goalY + 4} textAnchor="end" fontSize={FONT} fontWeight="600" fill="#334155">{targets.size === 1 ? numberText([...targets][0]!, 1) : 'Meta'}</text>
        {gaps.map((gap, i) => gap !== null && (columns || slot >= LABEL_SLOT || i === last) && (
          <text key={periods[i]!.period} x={x(i)} y={labelY(gap)} textAnchor="middle" fontSize={FONT} fontWeight="600" fill="#0f172a" {...HALO}>{shortValue(item, periods[i]!.result!.value)}</text>
        ))}
        {periods.map((period, i) => (
          <g key={period.period} onMouseEnter={() => setActive(i)}>
            <rect x={x(i) - slot / 2} y={0} width={slot} height={H} fill="transparent" />
            <text x={x(i)} y={H - 5} textAnchor="middle" fontSize={FONT} fill={active === i ? '#0f172a' : '#64748b'}>{periodLabel(item.frequency, period.period).slice(0, columns ? 2 : slot >= 34 ? 3 : 1)}</text>
          </g>
        ))}
      </svg>
      {active !== null && (
        <PeriodTooltip item={item} period={periods[active]!} x={x(active)} width={W}>
          {gaps[active] !== null && <span className="block">{gapText(item, gaps[active]!)}</span>}
        </PeriodTooltip>
      )}
    </span>
  );
};

export const GapLegend = () => (
  <span className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600" aria-hidden>
    {(['GREEN', 'YELLOW', 'RED'] as const).map((light) => (
      <span key={light} className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded" style={{ background: fillOf(light) }} /> {LIGHTS[light].label}</span>
    ))}
  </span>
);
