import { useMemo, useState } from 'react';
import type { MyLegalPeriod } from '../../../../types/vacations';
import { fmtDate } from '../vacationFormat';

/** Colores validados (CVD y vision normal) para el orden ocupados → en espera → disponibles. */
const SEGMENTS = [
  { key: 'taken', label: 'Ocupados', color: '#059669', hint: 'Días ya autorizados y descontados' },
  { key: 'pending', label: 'En espera', color: '#f59e0b', hint: 'Días solicitados que RH aún analiza' },
  { key: 'available', label: 'Disponibles', color: '#1e73b4', hint: 'Días que aún puedes solicitar' },
] as const;

type SegmentKey = (typeof SEGMENTS)[number]['key'];

const num = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

interface Summary {
  title: string;
  subtitle: string;
  total: number;
  values: Record<SegmentKey, number>;
}

const summarize = (periods: MyLegalPeriod[], title: string, subtitle: string): Summary => {
  const sum = (pick: (period: MyLegalPeriod) => number) => periods.reduce((acc, period) => acc + pick(period), 0);
  return {
    title,
    subtitle,
    total: sum((p) => p.days_entitled),
    values: { taken: sum((p) => p.days_taken), pending: sum((p) => p.days_pending), available: sum((p) => p.days_available) },
  };
};

/** Año desde el que se muestran botones por periodo en el resumen. */
const FIRST_CHIP_YEAR = 2023;

const SIZE = 200;
const STROKE = 26;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** Separacion de 2 px entre segmentos (mas el remate redondeado). */
const GAP = 2 + STROKE * 0.35;

interface DonutProps {
  values: Record<SegmentKey, number>;
  total: number;
  base: number;
  hover: SegmentKey | null;
  onHover: (key: SegmentKey | null) => void;
}

/** Dona de ocupados, en espera y disponibles; el centro muestra el total o el segmento señalado. */
const Donut = ({ values, total, base, hover, onHover }: DonutProps) => {
  const visible = SEGMENTS.filter((segment) => values[segment.key] > 0);
  const gap = visible.length > 1 ? GAP : 0;
  const lengths = visible.map((segment) => (values[segment.key] / base) * CIRCUMFERENCE);
  const arcs = visible.map((segment, index) => ({
    segment,
    dash: Math.max((lengths[index] ?? 0) - gap, 0.5),
    start: lengths.slice(0, index).reduce((sum, length) => sum + length, 0),
  }));
  const active = SEGMENTS.find((segment) => segment.key === hover);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[17rem]">
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="-rotate-90"
        role="img"
        aria-label={SEGMENTS.map((segment) => `${segment.label} ${num(values[segment.key])}`).join(', ')}
        onMouseLeave={() => onHover(null)}
      >
        <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="rgba(191,212,230,0.35)" strokeWidth={STROKE} />
        {arcs.map(({ segment, dash, start }) => (
          <circle
            key={segment.key}
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke={segment.color}
            strokeWidth={hover === segment.key ? STROKE + 4 : STROKE}
            strokeLinecap={visible.length > 1 ? 'round' : 'butt'}
            strokeDasharray={`${dash} ${CIRCUMFERENCE - dash}`}
            strokeDashoffset={-(start + gap / 2)}
            opacity={hover && hover !== segment.key ? 0.35 : 1}
            className="cursor-pointer transition-all"
            onMouseEnter={() => onHover(segment.key)}
          />
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {active ? (
          <>
            <span className="text-4xl font-bold leading-none text-[var(--unilabor-ink)]">{num(values[active.key])}</span>
            <span className="mt-1 text-xs text-[var(--unilabor-neutral)]">
              {active.label} · {Math.round((values[active.key] / base) * 100)} %
            </span>
          </>
        ) : (
          <>
            <span className="text-5xl font-bold leading-none text-[var(--unilabor-ink)]">{num(total)}</span>
            <span className="mt-1 text-xs text-[var(--unilabor-neutral)]">días en total</span>
          </>
        )}
      </div>
    </div>
  );
};

/**
 * Tarjeta con el resumen anual de vacaciones: total de dias del periodo y su
 * reparto en ocupados, en espera y disponibles (dona con el total al centro).
 * Si hay varios periodos vigentes se elige el año o el total.
 */
export const AnnualSummaryCard = ({ periods }: { periods: MyLegalPeriod[] }) => {
  const current = useMemo(() => periods.filter((period) => !period.expired), [periods]);
  /** Botones solo de los periodos que inician desde FIRST_CHIP_YEAR (el Total sigue sumando todos los vigentes). */
  const recent = useMemo(() => {
    const list = current.filter((period) => Number(period.period_start_date.slice(0, 4)) >= FIRST_CHIP_YEAR);
    return list.length > 0 ? list : current.slice(0, 1);
  }, [current]);
  const [choice, setChoice] = useState<number | 'all' | null>(null);
  const [hover, setHover] = useState<SegmentKey | null>(null);

  if (current.length === 0) {
    return (
      <div>
        <h2 className="text-sm font-bold text-[var(--color-brand-700)]">Resumen anual</h2>
        <p className="mt-2 text-xs text-[var(--unilabor-neutral)]">Sin periodo vigente todavía.</p>
      </div>
    );
  }

  const selected = choice ?? recent[0]!.seniority_year;
  const period = recent.find((item) => item.seniority_year === selected);
  const summary =
    selected === 'all' || !period
      ? summarize(current, 'Total vigente', `${current.length} periodos`)
      : summarize([period], `Año ${period.seniority_year} de servicio`, `Desde ${fmtDate(period.period_start_date)}`);
  const overdraft = summary.values.available < 0 ? -summary.values.available : 0;
  const shown: Record<SegmentKey, number> = { ...summary.values, available: Math.max(0, summary.values.available) };
  const base = Math.max(summary.total, shown.taken + shown.pending + shown.available, 1);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[var(--color-brand-700)]">Resumen anual</h2>
          <p className="text-[11px] text-[var(--unilabor-neutral)]">
            {summary.title} · {summary.subtitle}
          </p>
        </div>
        {current.length > 1 ? (
          <div className="flex flex-wrap gap-1">
            {[...recent.map((item) => [item.seniority_year, `Año ${item.seniority_year}`] as const), ['all', 'Total'] as const].map(([value, label]) => (
              <button
                key={String(value)}
                type="button"
                onClick={() => setChoice(value)}
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold transition ${
                  selected === value ? 'bg-[var(--color-brand-700)] text-white' : 'bg-[rgba(191,212,230,0.35)] text-[var(--color-brand-700)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="space-y-3">
        <Donut values={shown} total={summary.total} base={base} hover={hover} onHover={setHover} />
        <ul className="grid grid-cols-3 gap-2">
          {SEGMENTS.map((segment) => (
            <li
              key={segment.key}
              className={`rounded-lg px-2 py-1.5 text-center transition ${hover === segment.key ? 'bg-[rgba(191,212,230,0.35)]' : 'bg-[rgba(248,251,253,0.95)]'}`}
              title={segment.hint}
              onMouseEnter={() => setHover(segment.key)}
              onMouseLeave={() => setHover(null)}
            >
              <span className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--unilabor-neutral)]">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: segment.color }} aria-hidden="true" />
                {segment.label}
              </span>
              <span className="block text-lg font-bold text-[var(--unilabor-ink)]">{num(shown[segment.key])}</span>
            </li>
          ))}
        </ul>
      </div>
      {overdraft > 0 ? (
        <p className="text-[11px] font-semibold text-rose-700">Lo solicitado excede el saldo por {num(overdraft)} día(s).</p>
      ) : null}
    </div>
  );
};
