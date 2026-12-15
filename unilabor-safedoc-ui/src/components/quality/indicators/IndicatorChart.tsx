import { useState } from 'react';
import type { BoardItem, PeriodItem } from '../../../api/service.api-quality-indicators';
import { useElementWidth } from '../../../hooks/useElementWidth';
import { niceTicks } from '../../analytical/dashboard/analyteYearModel';
import { QUALITY } from '../ui/qualityStyles';
import { LIGHTS, numberText, periodLabel, targetText, valueText } from './indicatorFormat';

const H = 230;
const PAD = { top: 24, right: 12, bottom: 24, left: 44 };
const DOT = { GREEN: '#059669', YELLOW: '#f59e0b', RED: '#e11d48' } as const;

const shortLabel = (item: BoardItem, period: string) => periodLabel(item.frequency, period).slice(0, item.frequency === 'QUARTERLY' ? 2 : 3);

export interface ChartSeries {
  label: string;
  color: string;
  periods: PeriodItem[];
}

interface Props {
  item: BoardItem;
  /** Una línea por unidad; sin ella, la del propio indicador con su semáforo en cada punto. */
  series?: ChartSeries[];
}

/** Resultado de cada periodo (línea) contra su meta (línea discontinua), como en la ficha. */
export const IndicatorChart = ({ item, series: given }: Props) => {
  const { ref, width: W } = useElementWidth();
  const [active, setActive] = useState<number | null>(null);
  const { periods } = item;
  const series = (given ?? [{ label: 'Resultado', color: QUALITY.to, periods }]).map((line) => ({ ...line, values: line.periods.map((period) => period.result?.value ?? null) }));
  const targets = periods.map((period, i) => (series.every((line) => line.periods[i]!.state === 'BEFORE_START') ? null : period.target));
  const all = [...series.flatMap((line) => line.values), ...targets].filter((value): value is number => value !== null);
  const low = Math.min(...all);
  const high = Math.max(...all);
  const margin = (high - low || Math.abs(high) || 1) * 0.15;
  const min = Math.max(low - margin, 0);
  const max = high + margin;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = Math.max(W - PAD.left - PAD.right, 1) / periods.length;
  const x = (i: number) => PAD.left + slot * (i + 0.5);
  const y = (value: number) => PAD.top + ((max - value) * plotH) / (max - min);
  // Un periodo sin dato corta la línea.
  const path = (values: Array<number | null>) => values.map((value, i) => (value === null ? '' : `${i > 0 && values[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)},${y(value).toFixed(1)}`)).join('');
  const shown = active === null ? null : periods[active]!;

  return (
    <figure>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        <span className="mr-auto text-sm font-semibold text-slate-900">Seguimiento contra la meta</span>
        {series.map((line) => (
          <span key={line.label} className="inline-flex items-center gap-1.5"><svg width="18" height="8" aria-hidden><line x1="0" x2="18" y1="4" y2="4" stroke={line.color} strokeWidth="2" /></svg> {line.label}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><svg width="18" height="8" aria-hidden><line x1="0" x2="18" y1="4" y2="4" stroke="#475569" strokeWidth="2" strokeDasharray="5 3" /></svg> Meta</span>
      </figcaption>
      <div ref={ref} className="relative mt-2" style={{ height: H }} onMouseLeave={() => setActive(null)}>
        {/* Los mismos datos están en la tabla de abajo. */}
        <svg width={W} height={H} className="absolute inset-0" aria-hidden>
          {niceTicks(min, max).map((tick) => (
            <g key={tick}>
              {!targets.includes(tick) && <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} stroke="#e2e8f0" />}
              <text x={PAD.left - 7} y={y(tick) + 4} textAnchor="end" fontSize="11" fill="#64748b">{numberText(tick, 3)}</text>
            </g>
          ))}
          {item.unit && <text x={2} y={11} fontSize="11" fill="#64748b">{item.unit}</text>}
          {active !== null && <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={H - PAD.bottom} stroke="#94a3b8" />}
          {targets.map((target, i) => target !== null && (
            <line key={periods[i]!.period} x1={PAD.left + slot * i} x2={PAD.left + slot * (i + 1)} y1={y(target)} y2={y(target)} stroke="#475569" strokeWidth="1.5" strokeDasharray="5 4" />
          ))}
          {series.map((line) => <path key={line.label} d={path(line.values)} fill="none" stroke={line.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
          {periods.map((period, i) => (
            <g key={period.period} onMouseEnter={() => setActive(i)}>
              <rect x={PAD.left + slot * i} y={0} width={slot} height={H} fill="transparent" />
              <text x={x(i)} y={H - 7} textAnchor="middle" fontSize="11" fill={active === i ? '#0f172a' : '#475569'}>{slot < 30 ? shortLabel(item, period.period).slice(0, 1) : shortLabel(item, period.period)}</text>
              {series.map((line) => {
                const value = line.values[i];
                if (value === null || value === undefined) return null;
                const light = line.periods[i]!.light;
                return <circle key={line.label} cx={x(i)} cy={y(value)} r={active === i ? 6 : 5} fill={given ? line.color : light ? DOT[light] : '#94a3b8'} stroke="#fff" strokeWidth="2" />;
              })}
            </g>
          ))}
        </svg>
        {shown && (
          <div
            className="pointer-events-none absolute z-10 w-44 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-lg"
            style={{ top: PAD.top, left: x(active!) + 190 < W ? x(active!) + 12 : Math.max(x(active!) - 188, 0) }}
          >
            <p className="font-semibold text-slate-900">{periodLabel(item.frequency, shown.period)}</p>
            {series.map((line) => {
              const result = line.periods[active!]!.result;
              return (
                <p key={line.label} className="mt-1 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">{given && <span className="h-0.5 w-3 rounded-full" style={{ background: line.color }} aria-hidden />} {line.label}</span>
                  <span className="font-semibold text-slate-900">{result ? valueText(item.kind, item.unit, result.value) : 'Sin dato'}</span>
                </p>
              );
            })}
            <p className="mt-1 flex justify-between"><span>Meta</span><span className="text-slate-900">{targetText(item, shown.target)}</span></p>
            {!given && shown.light && <p className="mt-1">{LIGHTS[shown.light].label}</p>}
          </div>
        )}
      </div>
    </figure>
  );
};
