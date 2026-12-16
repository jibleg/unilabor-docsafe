import { useState, type ReactNode } from 'react';
import type { BoardItem } from '../../../api/service.api-quality-indicators';
import { useElementWidth } from '../../../hooks/useElementWidth';
import { QUALITY } from '../ui/qualityStyles';
import { HALO, LABEL_SLOT, cellText, fillOf, shortValue } from './boardModel';
import { numberText, periodLabel, targetText } from './indicatorFormat';
import { PeriodTooltip } from './PeriodTooltip';

const HEIGHT = 320;
const HEIGHT_PHONE = 260;
const FONT = 13;
const PAD = { top: 32, right: 10, bottom: 28, left: 42 };
const GOAL_ZONE = '#ecfdf5';

/** Límites del eje: las columnas parten de cero; la línea se acerca a los valores para que se vea el cambio. */
const domainOf = (values: number[], fromZero: boolean): [number, number] => {
  const low = Math.min(...values);
  const high = Math.max(...values);
  if (fromZero) return [0, (high || 1) * 1.2];
  const margin = (high - low || Math.abs(high) || 1) * 0.18;
  return [Math.max(low - margin, 0), high + margin];
};

/** Línea para los mensuales (la tendencia) y columnas para los trimestrales (pocos periodos). */
const PeriodsChart = ({ item }: { item: BoardItem }) => {
  const { ref, width: W } = useElementWidth();
  const [active, setActive] = useState<number | null>(null);
  const { periods } = item;
  const H = W < 520 ? HEIGHT_PHONE : HEIGHT;
  const columns = item.frequency !== 'MONTHLY';
  const values = periods.map((period) => period.result?.value ?? null);
  const targets = periods.map((period) => (period.state === 'BEFORE_START' ? null : period.target));
  const [min, max] = domainOf([...values, ...targets].filter((value): value is number => value !== null), columns);
  const bottom = H - PAD.bottom;
  const slot = Math.max(W - PAD.left - PAD.right, 1) / periods.length;
  const left = (i: number) => PAD.left + slot * i;
  const x = (i: number) => left(i) + slot / 2;
  const y = (value: number) => PAD.top + ((max - value) * (bottom - PAD.top)) / (max - min);
  const labelAll = columns || slot >= LABEL_SLOT;
  const last = values.findLastIndex((value) => value !== null);
  // El último valor se escribe a la derecha de su punto, donde aún no hay línea; en diciembre ya no cabe.
  const beside = !labelAll && last < periods.length - 1;
  const lastTarget = targets.findLast((target) => target !== null) ?? null;
  // Un periodo sin dato corta la línea.
  const path = values.map((value, i) => (value === null ? '' : `${i > 0 && values[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)},${y(value).toFixed(1)}`)).join('');
  const barW = Math.min(slot * 0.5, 88);
  const axisText = (period: string) => periodLabel(item.frequency, period).slice(0, columns ? 2 : slot >= 34 ? 3 : 1);

  /** Sobre el punto; debajo si es más bajo que sus vecinos, para que la línea no cruce el número. */
  const labelShift = (i: number, value: number) => {
    if (columns) return -6;
    if (beside) return 4;
    const around = [values[i - 1], values[i + 1]].filter((near) => near !== null && near !== undefined);
    const lowest = around.length > 0 && around.every((near) => near > value);
    return lowest && y(value) + 22 < bottom ? 20 : -11;
  };

  const column = (i: number, value: number): ReactNode => {
    const top = Math.min(y(value), bottom - 2);
    const r = Math.min(4, bottom - top);
    return <path d={`M${x(i) - barW / 2},${bottom}V${top + r}q0,${-r} ${r},${-r}h${barW - 2 * r}q${r},0 ${r},${r}V${bottom}Z`} fill={fillOf(periods[i]!.light)} opacity={active === null || active === i ? 1 : 0.6} />;
  };

  return (
    <span ref={ref} className="relative block" style={{ height: H }} onMouseLeave={() => setActive(null)}>
      <svg width={W} height={H} className="absolute inset-0" aria-hidden>
        {targets.map((target, i) => target !== null && (
          <rect key={periods[i]!.period} x={left(i)} width={slot + 0.5} fill={GOAL_ZONE}
            y={item.direction === 'HIGHER' ? PAD.top - 12 : y(target)} height={Math.max(item.direction === 'HIGHER' ? y(target) - PAD.top + 12 : bottom - y(target), 0)} />
        ))}
        <line x1={PAD.left} x2={W - PAD.right} y1={bottom} y2={bottom} stroke="#e2e8f0" />
        {active !== null && !columns && <line x1={x(active)} x2={x(active)} y1={PAD.top - 12} y2={bottom} stroke="#94a3b8" />}
        {!columns && <path d={path} fill="none" stroke={QUALITY.to} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
        {values.map((value, i) => value !== null && (
          <g key={periods[i]!.period}>
            {columns ? column(i, value) : <circle cx={x(i)} cy={y(value)} r={active === i ? 7 : 5.5} fill={fillOf(periods[i]!.light)} stroke="#fff" strokeWidth="2" />}
          </g>
        ))}
        {targets.map((target, i) => target !== null && (
          <line key={periods[i]!.period} x1={left(i)} x2={left(i + 1)} y1={y(target)} y2={y(target)} stroke="#475569" strokeWidth="1.5" strokeDasharray="5 4" />
        ))}
        {lastTarget !== null && <text x={PAD.left - 5} y={y(lastTarget) + 4} textAnchor="end" fontSize={FONT} fill="#475569">{numberText(lastTarget, 1)}</text>}
        {values.map((value, i) => value !== null && (labelAll || i === last) && (
          <text key={periods[i]!.period} x={beside ? x(i) + 9 : x(i)} y={y(value) + labelShift(i, value)} textAnchor={beside ? 'start' : 'middle'} fontSize={FONT} fontWeight="600" fill="#0f172a" {...HALO}>{shortValue(item, value)}</text>
        ))}
        {periods.map((period, i) => (
          <g key={period.period} onMouseEnter={() => setActive(i)}>
            <rect x={left(i)} y={0} width={slot} height={H} fill="transparent" />
            <text x={x(i)} y={H - 5} textAnchor="middle" fontSize={FONT} fill={active === i ? '#0f172a' : '#64748b'}>{axisText(period.period)}</text>
          </g>
        ))}
      </svg>
      {active !== null && (
        <PeriodTooltip item={item} period={periods[active]!} x={x(active)} width={W} />
      )}
    </span>
  );
};

/** Anual: un solo valor; la barra dice cuánto falta para la meta. */
const ProgressChart = ({ item }: { item: BoardItem }) => {
  const period = item.periods[0]!;
  const value = period.result?.value ?? 0;
  const target = period.target ?? 0;
  const max = item.kind === 'PERCENT' ? 100 : Math.max(value, target) * 1.15 || 1;
  const at = (amount: number) => `${Math.min((amount / max) * 100, 100)}%`;
  const meets = item.direction === 'HIGHER' ? { left: at(target), right: 0 } : { left: 0, width: at(target) };
  return (
    <span className="flex h-[200px] flex-col justify-center">
      <span className="relative block h-12">
        <span className="absolute inset-0 overflow-hidden rounded-md bg-slate-100">
          {period.target !== null && <span className="absolute inset-y-0" style={{ ...meets, background: '#d1fae5' }} />}
          <span className="absolute inset-y-0 left-0 rounded-r-md" style={{ width: at(value), background: fillOf(period.light) }} />
        </span>
        {period.target !== null && <span className="absolute -inset-y-1.5 w-0.5 -translate-x-1/2 bg-slate-700 ring-2 ring-white" style={{ left: at(target) }} />}
      </span>
      <span className="relative mt-3 block h-5 text-sm tabular-nums text-slate-500">
        <span className="absolute left-0">0</span>
        {period.target !== null && <span className="absolute -translate-x-full whitespace-nowrap font-medium text-slate-600" style={{ left: at(target) }}>Meta {targetText(item, target)}</span>}
      </span>
    </span>
  );
};

/** El año del indicador contra su meta; la lectura completa de los periodos va en su etiqueta y en el detalle. */
export const GoalChart = ({ item }: { item: BoardItem }) => (
  <span className="block" role="img" aria-label={item.periods.filter((period) => period.result).map((period) => cellText(item, period)).join('; ')}>
    {item.frequency === 'ANNUAL' ? <ProgressChart item={item} /> : <PeriodsChart item={item} />}
  </span>
);

export const GoalLegend = () => (
  <span className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600" aria-hidden>
    <span className="inline-flex items-center gap-1.5"><svg width="20" height="8"><line x1="0" x2="20" y1="4" y2="4" stroke="#475569" strokeWidth="1.5" strokeDasharray="5 4" /></svg> Meta</span>
    <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded border border-emerald-200 bg-emerald-50" /> Zona donde se cumple</span>
  </span>
);
