import { useState } from 'react';
import type { YearSummary } from '../../../../types/vacations';
import { nearbyYears } from './vacationPalette';

/** Colores para el orden ocupados → dias colectivos → en espera → disponibles. */
const SEGMENTS = [
  { key: 'taken', label: 'Ocupados', color: '#059669', hint: 'Días ya autorizados y descontados' },
  { key: 'collective', label: 'Colectivos', color: '#7c3aed', hint: 'Días colectivos (Semana Santa…) que se te descontarán' },
  { key: 'pending', label: 'En espera', color: '#f59e0b', hint: 'Días solicitados que RH aún analiza' },
  { key: 'available', label: 'Disponibles', color: '#1e73b4', hint: 'Días que aún puedes solicitar' },
] as const;

type SegmentKey = (typeof SEGMENTS)[number]['key'];

const num = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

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
 * Tarjeta con el resumen anual de vacaciones: total de dias del año (cupos de
 * sus dos semestres) y su reparto en ocupados, en espera y disponibles. Cada
 * año inicia en 0; se elige entre el año vigente, el anterior y el siguiente.
 */
export const AnnualSummaryCard = ({ years, currentYear }: { years: YearSummary[]; currentYear: number }) => {
  const [choice, setChoice] = useState<number | null>(null);
  const [hover, setHover] = useState<SegmentKey | null>(null);

  if (years.length === 0) {
    return (
      <div>
        <h2 className="text-sm font-bold text-[var(--color-brand-700)]">Resumen anual</h2>
        <p className="mt-2 text-xs text-[var(--unilabor-neutral)]">Sin vacaciones calculadas todavía.</p>
      </div>
    );
  }

  const shownYears = nearbyYears(years, currentYear);
  const selected = shownYears.find((item) => item.year === (choice ?? currentYear)) ?? shownYears[shownYears.length - 1]!;
  const projected = selected.semesters.some((semester) => semester.projected);
  const values: Record<SegmentKey, number> = {
    taken: selected.used_days,
    collective: selected.collective_days,
    pending: selected.pending_days,
    available: selected.available_days,
  };
  const overdraft = values.available < 0 ? -values.available : 0;
  const shown: Record<SegmentKey, number> = { ...values, available: Math.max(0, values.available) };
  const base = Math.max(selected.total_days, shown.taken + shown.collective + shown.pending + shown.available, 1);

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold text-[var(--color-brand-700)]">Resumen {selected.year}</h2>
          <p className="text-[11px] text-[var(--unilabor-neutral)]">
            {selected.semesters.map((semester) => `${semester.half === 1 ? 'Ene–Jun' : 'Jul–Dic'}: ${num(semester.quota_days + semester.adjustment_days + semester.transfer_days)}`).join(' · ')}
            {projected ? ' · proyección hasta que RH calcule las vacaciones' : ''}
          </p>
        </div>
        {shownYears.length > 1 ? (
          <div className="flex shrink-0 gap-1">
            {shownYears.map((item) => (
              <button
                key={item.year}
                type="button"
                onClick={() => setChoice(item.year)}
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold transition ${
                  selected.year === item.year ? 'bg-[var(--color-brand-700)] text-white' : 'bg-[color-mix(in_srgb,var(--color-brand-200)_35%,transparent)] text-[var(--color-brand-700)]'
                }`}
              >
                {item.year}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="space-y-3">
        <Donut values={shown} total={selected.total_days} base={base} hover={hover} onHover={setHover} />
        <ul className="grid grid-cols-3 gap-2">
          {SEGMENTS.map((segment) => (
            <li
              key={segment.key}
              className={`rounded-lg px-2 py-1.5 text-center transition ${hover === segment.key ? 'bg-[color-mix(in_srgb,var(--color-brand-200)_35%,transparent)]' : 'bg-[rgba(248,250,252,0.95)]'}`}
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
