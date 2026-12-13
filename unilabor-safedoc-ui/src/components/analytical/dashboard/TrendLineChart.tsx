import { monthShort } from './dashboardStyles';

export interface ChartSeries {
  label: string;
  color: string;
  values: Array<number | null>;
  dashed?: boolean;
  strong?: boolean;
}

export interface ChartReference {
  value: number;
  label: string;
  color: string;
}

interface Props {
  title: string;
  months: string[];
  series: ChartSeries[];
  references?: ChartReference[];
  /** Banda sombreada (p. ej. ± sesgo permitido por mes). */
  band?: Array<{ min: number; max: number } | null>;
  format?: (value: number) => string;
  /** Ancho del lienzo: mayor en paneles anchos para que el texto no se agrande. */
  viewWidth?: number;
  /** Marcas fijas del eje Y (p. ej. −3…+3 DE); por defecto, 5 marcas repartidas. */
  ticks?: number[];
}

const H = 220;
const PAD = { top: 14, right: 16, bottom: 26, left: 40 };

/** Grafica de lineas por mes en SVG (sin dependencias). Los huecos cortan la linea. */
export const TrendLineChart = ({ title, months, series, references = [], band, format = (v) => v.toFixed(2), viewWidth: W = 640, ticks: fixedTicks }: Props) => {
  const values = [
    ...series.flatMap((s) => s.values.filter((v): v is number => v !== null)),
    ...references.map((r) => r.value),
    ...(band ?? []).flatMap((b) => (b ? [b.min, b.max] : [])),
  ];
  if (!values.length) return null;
  let min = Math.min(...values);
  let max = Math.max(...values);
  const pad = (max - min || Math.abs(max) || 1) * 0.12;
  min -= pad;
  max += pad;
  const x = (i: number) => PAD.left + (months.length > 1 ? (i * (W - PAD.left - PAD.right)) / (months.length - 1) : (W - PAD.left - PAD.right) / 2);
  const y = (v: number) => PAD.top + ((max - v) * (H - PAD.top - PAD.bottom)) / (max - min);
  const ticks = fixedTicks?.filter((t) => t >= min && t <= max) ?? Array.from({ length: 5 }, (_, i) => min + ((max - min) * i) / 4);

  const segments = (vals: Array<number | null>) => {
    const out: string[] = [];
    let current = '';
    vals.forEach((v, i) => {
      if (v === null) {
        if (current) out.push(current);
        current = '';
        return;
      }
      current += `${current ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    });
    if (current) out.push(current);
    return out;
  };

  const bandPath = (() => {
    if (!band) return '';
    return band
      .map((b, i) => (b ? `M${x(i) - 6},${y(b.max)}H${x(i) + 6}V${y(b.min)}H${x(i) - 6}Z` : ''))
      .join('');
  })();

  return (
    <figure className="space-y-2">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-500">{title}</span>
        <span className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
          {series.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1">
              <svg width="18" height="6" aria-hidden="true">
                <line x1="0" y1="3" x2="18" y2="3" stroke={s.color} strokeWidth={s.strong ? 3 : 2} strokeDasharray={s.dashed ? '4 3' : undefined} />
              </svg>
              {s.label}
            </span>
          ))}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={title}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#f1f5f9" />
            <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
              {fixedTicks ? String(t) : (Math.abs(t) < 0.05 ? 0 : t).toFixed(1)}
            </text>
          </g>
        ))}
        {months.map((m, i) => (
          <text key={m} x={x(i)} y={H - 8} textAnchor="middle" fontSize="9" fill="#64748b">
            {monthShort(m)}
          </text>
        ))}
        {bandPath && <path d={bandPath} fill="#ecfccb" opacity="0.9" />}
        {references.map((r) => (
          <g key={r.label}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(r.value)} y2={y(r.value)} stroke={r.color} strokeDasharray="5 4" />
            <text x={W - PAD.right} y={y(r.value) - 3} textAnchor="end" fontSize="9" fill={r.color}>
              {r.label}
            </text>
          </g>
        ))}
        {series.map((s) =>
          segments(s.values).map((d, i) => (
            <path
              key={`${s.label}-${i}`}
              d={d}
              fill="none"
              stroke={s.color}
              strokeWidth={s.strong ? 2.5 : 1.5}
              strokeDasharray={s.dashed ? '4 3' : undefined}
              strokeLinejoin="round"
            />
          )),
        )}
        {series.map((s) =>
          s.values.map((v, i) =>
            v === null ? null : (
              <circle key={`${s.label}-p${i}`} cx={x(i)} cy={y(v)} r={s.strong ? 3.5 : 2.5} fill="#fff" stroke={s.color} strokeWidth="1.5">
                <title>{`${s.label} · ${monthShort(months[i]!)}: ${format(v)}`}</title>
              </circle>
            ),
          ),
        )}
      </svg>
    </figure>
  );
};
