import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { monthShort } from './dashboardStyles';
import { labelSpot, niceTicks, spreadLabels } from './analyteYearModel';

export interface MonthSeries {
  label: string;
  /** Nombre corto junto al último punto («N1»). */
  short?: string;
  color: string;
  values: Array<number | null>;
  /** Serie principal: línea gruesa con su valor escrito en cada mes. */
  main?: boolean;
  /** Solo puntos, sin línea que los una. */
  dots?: boolean;
}

/** Verde = cumple, ámbar = vigilar, rojo = fuera. */
type Tone = 'good' | 'warn' | 'bad';

export interface ChartZone {
  from: number;
  to: number;
  tone: Tone;
}

interface Props {
  title: ReactNode;
  /** Nombre de la gráfica para lectores de pantalla. */
  name: string;
  /** Qué mide y cómo se lee, en una o dos frases cortas. */
  description?: ReactNode;
  /** Unidad del eje vertical. */
  unit: string;
  months: string[];
  series: MonthSeries[];
  /** Franjas horizontales fijas; las de borde infinito llegan hasta la orilla. */
  zones?: ChartZone[];
  /** Permitido de cada mes (franja verde que cambia con el límite vigente). */
  allowed?: Array<{ min: number; max: number } | null>;
  /** Valores que siempre llevan marca en el eje (los límites de las franjas). */
  marks?: number[];
  /** Valores que el eje siempre incluye. */
  include?: number[];
  legend?: Array<{ tone: Tone; label: string }>;
  height?: number;
  format: (value: number) => string;
  onSelect: (month: string) => void;
}

const TONE: Record<Tone, string> = { good: '#e3f7ea', warn: '#fdf3d0', bad: '#ffe6e9' };
const PAD = { top: 22, right: 30, bottom: 24, left: 44 };
const FALLBACK_WIDTH = 640;

/** Ancho real del lienzo: el texto mide lo mismo en una tarjeta angosta que en una ancha. */
const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
};

/** Tramos de meses seguidos con dato: un mes vacío corta la línea. */
const linePaths = (values: Array<number | null>, x: (i: number) => number, y: (v: number) => number) => {
  let path = '';
  values.forEach((v, i) => {
    if (v !== null) path += `${i > 0 && values[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
  });
  return path;
};

/**
 * Gráfica por mes. Cada mes es una columna completa que se puede pulsar: al pasar
 * el mouse o enfocarla muestra los valores y al pulsarla abre el detalle. Con el
 * teclado, la gráfica es una parada de Tab y las flechas cambian de mes.
 */
export const MonthChart = ({
  title,
  name,
  description,
  unit,
  months,
  series,
  zones = [],
  allowed,
  marks = [],
  include = [],
  legend = [],
  height: H = 236,
  format,
  onSelect,
}: Props) => {
  const { ref, width: W } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const [tabStop, setTabStop] = useState(months.length - 1);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const clipId = `plot-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  const hasData = (i: number) => series.some((s) => s.values[i] !== null);
  const all = [
    ...series.flatMap((s) => s.values.filter((v): v is number => v !== null)),
    ...(allowed ?? []).flatMap((b) => (b ? [b.min, b.max] : [])),
    ...marks,
    ...include,
  ];
  const low = Math.min(...all);
  const high = Math.max(...all);
  const margin = (high - low || Math.abs(high) || 1) * 0.1;
  // Si el eje arranca en cero (la DE no puede ser negativa), se queda pegado a cero.
  const min = low === 0 ? 0 : low - margin;
  const max = high + margin;

  const plotW = Math.max(W - PAD.left - PAD.right, 1);
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / months.length;
  const x = (i: number) => PAD.left + slot * (i + 0.5);
  const y = (v: number) => PAD.top + ((max - v) * plotH) / (max - min);
  const clampY = (v: number) => Math.min(Math.max(y(v), PAD.top), PAD.top + plotH);
  const ticks = [...niceTicks(min, max).filter((t) => marks.every((m) => m === t || Math.abs(y(m) - y(t)) > 16)), ...marks].filter(
    (t, i, list) => list.indexOf(t) === i,
  );
  const decimals = Math.min(3, Math.max(0, ...ticks.map((t) => (String(t).split('.')[1] ?? '').length)));

  const last = months.findLastIndex((_, i) => hasData(i));
  const named = series.flatMap((s) => (s.short && s.values[last] != null ? [{ ...s, y: y(s.values[last]!) }] : []));
  const nameY = spreadLabels(named.map((s) => s.y), 12, PAD.top + plotH);

  // Con la cifra del valor principal encima del punto, los nombres se recorren para no tocarla.
  const nameGap = series.some((s) => s.main) ? 17 : 9;

  const move = (event: KeyboardEvent, i: number) => {
    const target = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: months.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = Math.min(Math.max(target, 0), months.length - 1);
    setTabStop(next);
    buttons.current[next]?.focus();
  };
  const valuesText = (i: number) =>
    hasData(i) ? series.flatMap((s) => (s.values[i] === null ? [] : [`${s.label} ${format(s.values[i]!)}`])).join(', ') : 'sin datos';

  return (
    <figure className="min-w-0">
      <figcaption>
        <div className="text-sm font-semibold text-slate-900">{title}</div>
        {description && <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-600">{description}</p>}
        {(series.length > 1 || legend.length > 0) && (
          <ul className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-600">
            {series.length > 1 &&
              series.map((s) => (
                <li key={s.label} className="inline-flex items-center gap-1.5">
                  <svg width={s.dots ? 9 : 18} height="9" aria-hidden>
                    {!s.dots && <line x1="0" y1="4.5" x2="18" y2="4.5" stroke={s.color} strokeWidth={s.main ? 3 : 2} />}
                    <circle cx={s.dots ? 4.5 : 9} cy="4.5" r={s.dots ? 4 : 3} fill={s.color} />
                  </svg>
                  {s.label}
                </li>
              ))}
            {legend.map((l) => (
              <li key={l.label} className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm ring-1 ring-inset ring-slate-900/10" style={{ background: TONE[l.tone] }} aria-hidden />
                {l.label}
              </li>
            ))}
          </ul>
        )}
      </figcaption>

      <div ref={ref} className="relative mt-2" style={{ height: H }} role="group" aria-label={`${name}. Flechas para cambiar de mes, Entrar para ver el detalle.`}>
        <svg width={W} height={H} className="absolute inset-0" aria-hidden>
          <clipPath id={clipId}>
            <rect x={PAD.left} y={PAD.top} width={plotW} height={plotH} />
          </clipPath>
          <g clipPath={`url(#${clipId})`}>
            {zones.map((z) => (
              <rect key={`${z.from}:${z.to}`} x={PAD.left} y={clampY(z.to)} width={plotW} height={Math.max(clampY(z.from) - clampY(z.to), 0)} fill={TONE[z.tone]} />
            ))}
            {allowed?.map((b, i) => b && <rect key={months[i]} x={x(i) - slot / 2} y={y(b.max)} width={slot + 0.5} height={y(b.min) - y(b.max)} fill={TONE.good} />)}
            {months.map((m, i) => !hasData(i) && <rect key={m} x={x(i) - slot / 2} y={PAD.top} width={slot} height={plotH} fill="#f8fafc" />)}
          </g>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={marks.includes(t) ? '#94a3b8' : '#e2e8f0'} />
              <text x={PAD.left - 7} y={y(t) + 4} textAnchor="end" fontSize="11" fill={marks.includes(t) ? '#1e293b' : '#64748b'} fontWeight={marks.includes(t) ? 600 : 400}>
                {t.toLocaleString('es-MX', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
              </text>
            </g>
          ))}
          <text x={2} y={11} fontSize="11" fill="#64748b">{unit}</text>
          {active !== null && <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} stroke="#64748b" />}
          {months.map((m, i) => (
            <g key={m}>
              <text x={x(i)} y={H - 7} textAnchor="middle" fontSize="11" fill={active === i ? '#0f172a' : '#475569'} fontWeight={active === i ? 600 : 400}>
                {monthShort(m)}
              </text>
              {!hasData(i) && (
                <text x={x(i)} y={PAD.top + plotH / 2 + 4} textAnchor="middle" fontSize="11" fill="#64748b" stroke="#f8fafc" strokeWidth="6" paintOrder="stroke">
                  {slot >= 52 ? 'sin datos' : '—'}
                </text>
              )}
            </g>
          ))}
          {series.map((s) => !s.dots && <path key={s.label} d={linePaths(s.values, x, y)} fill="none" stroke={s.color} strokeWidth={s.main ? 3 : 2} strokeLinejoin="round" strokeLinecap="round" />)}
          {series.map((s) =>
            s.values.map((v, i) => v !== null && <circle key={`${s.label}-${months[i]}`} cx={x(i)} cy={y(v)} r={(s.main ? 5 : 4) + (active === i ? 1 : 0)} fill={s.color} stroke="#fff" strokeWidth="2" />),
          )}
          {series.map(
            (s) =>
              s.main &&
              slot >= 34 &&
              s.values.map((v, i) => {
                if (v === null) return null;
                const others = series.flatMap((o) => (o !== s && o.values[i] != null ? [y(o.values[i]!)] : []));
                const free = labelSpot(y(v), others);
                // A la derecha del último mes van los nombres de los niveles.
                const spot = free === 'right' && i === last && named.length > 0 ? 'above' : free;
                return (
                  <text
                    key={months[i]}
                    x={x(i) + (spot === 'right' ? 9 : 0)}
                    y={y(v) + { above: -10, below: 19, right: 4 }[spot]}
                    textAnchor={spot === 'right' ? 'start' : 'middle'}
                    fontSize="12"
                    fontWeight="600"
                    fill="#0f172a"
                    stroke="#fff"
                    strokeWidth="3"
                    paintOrder="stroke"
                  >
                    {format(v)}
                  </text>
                );
              }),
          )}
          {named.map((s, k) => (
            <text key={s.label} x={x(last) + nameGap} y={nameY[k]! + 4} fontSize="11" fill="#334155" stroke="#fff" strokeWidth="3" paintOrder="stroke">
              {s.short}
            </text>
          ))}
        </svg>

        {/* Zona de clic: la columna completa del mes. `card-link` evita que se encoja al presionar. */}
        {months.map((m, i) => (
          <button
            key={m}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            className="card-link absolute rounded-lg"
            style={{ left: PAD.left + slot * i, width: slot, top: 0, height: H }}
            tabIndex={i === Math.min(tabStop, months.length - 1) ? 0 : -1}
            aria-label={`${monthShort(m)}: ${valuesText(i)}. Ver detalle`}
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
            onFocus={(event) => {
              // Solo con teclado: al cerrar el detalle con el mouse no debe quedar la etiqueta abierta.
              if (event.currentTarget.matches(':focus-visible')) setActive(i);
              setTabStop(i);
            }}
            onBlur={() => setActive(null)}
            onKeyDown={(event) => move(event, i)}
            onClick={() => onSelect(m)}
          />
        ))}

        {active !== null && months[active] && (
          <div
            className="pointer-events-none absolute z-10 w-40 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
            // Al lado de la columna, del lado donde cabe: no tapa el punto que se está viendo.
            style={{ top: PAD.top, left: x(active) + 172 < W ? x(active) + 12 : Math.max(x(active) - 172, 0) }}
          >
            <p className="mb-1 font-semibold text-slate-900">{monthShort(months[active])}</p>
            {hasData(active) ? (
              series.map(
                (s) =>
                  s.values[active] !== null && (
                    <p key={s.label} className="flex items-center justify-between gap-2 text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-0.5 w-3 rounded-full" style={{ background: s.color }} aria-hidden /> {s.label}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900">{format(s.values[active]!)}</span>
                    </p>
                  ),
              )
            ) : (
              <p className="text-slate-600">Sin datos</p>
            )}
            <p className="mt-1 text-[11px] text-slate-500">Clic: ver detalle</p>
          </div>
        )}
      </div>
    </figure>
  );
};
