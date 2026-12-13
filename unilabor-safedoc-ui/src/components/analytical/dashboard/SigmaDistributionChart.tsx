import { Table2 } from 'lucide-react';
import { useId, useState } from 'react';
import { SIGMA_BANDS, SIGMA_BAND_COLOR, SIGMA_BAND_RANGE, type Bands } from './overviewModel';
import { monthShort } from './dashboardStyles';

interface Props {
  months: string[];
  /** Distribución por mes, en el orden de `months`. */
  bands: Bands[];
  /** Mes de corte: su columna se resalta. */
  highlight?: string | null;
  onSelectMonth?: (month: string) => void;
  /** Ancho del lienzo: menor en columnas angostas para que el texto no se encoja. */
  viewWidth?: number;
}

const H = 230;
const PAD = { top: 12, right: 8, bottom: 26, left: 34 };
const GAP = 2;
/** De abajo hacia arriba: lo grave queda pegado a la base, fácil de comparar entre meses. */
const STACK_ORDER = [...SIGMA_BANDS].reverse();

const totalOf = (b: Bands) => SIGMA_BANDS.reduce((sum, band) => sum + b[band], 0);

/** Contorno de la columna: tope redondeado (4 px), base recta sobre el eje. */
const columnClip = (x: number, y: number, w: number, h: number, r = 4) =>
  `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;

/**
 * Columnas apiladas al 100 %: qué parte de los analitos evaluados cada mes cae en
 * cada categoría de sigma. Lo grave (rojo) va abajo. Pasar el mouse da el conteo;
 * «Tabla» muestra los mismos números sin color.
 */
export const SigmaDistributionChart = ({ months: allMonths, bands: allBands, highlight, onSelectMonth, viewWidth: W = 640 }: Props) => {
  // Los meses vacíos del inicio del año no aportan: la gráfica empieza en el primer mes con datos.
  const first = Math.max(0, allBands.findIndex((b) => totalOf(b) > 0));
  const months = allMonths.slice(first);
  const bands = allBands.slice(first);
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(months.length, 1);
  const barW = Math.min(36, slot * 0.62);
  const y = (pct: number) => PAD.top + plotH * (1 - pct);
  const hovered = hover !== null ? bands[hover] : null;

  return (
    <figure className="space-y-3">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
          {SIGMA_BANDS.map((band) => (
            <span key={band} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SIGMA_BAND_COLOR[band] }} aria-hidden="true" />
              {band} <span className="text-slate-400">{SIGMA_BAND_RANGE[band]}</span>
            </span>
          ))}
        </span>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
          aria-pressed={asTable}
          onClick={() => setAsTable((v) => !v)}
        >
          <Table2 size={12} /> {asTable ? 'Gráfica' : 'Tabla'}
        </button>
      </figcaption>

      {asTable ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
              <tr className="border-b border-slate-100">
                <th className="px-2 py-1.5 text-left">Mes</th>
                {SIGMA_BANDS.map((band) => <th key={band} className="px-2 py-1.5 text-right">{band}</th>)}
                <th className="px-2 py-1.5 text-right">Evaluados</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 tabular-nums">
              {months.map((m, i) => (
                <tr key={m} className={m === highlight ? 'bg-lime-50/60' : undefined}>
                  <td className="px-2 py-1 font-medium text-slate-700">{monthShort(m)}</td>
                  {SIGMA_BANDS.map((band) => <td key={band} className="px-2 py-1 text-right">{bands[i]![band] || '—'}</td>)}
                  <td className="px-2 py-1 text-right font-medium">{totalOf(bands[i]!) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Distribución de sigma por mes">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#c2c2c2' : '#ececec'} />
                <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end" fontSize="9" fill="#666">{Math.round(t * 100)}%</text>
              </g>
            ))}
            {months.map((m, i) => {
              const b = bands[i]!;
              const total = totalOf(b);
              const cx = PAD.left + slot * i + slot / 2;
              const x0 = cx - barW / 2;
              let acc = 0;
              return (
                <g key={m}>
                  {m === highlight && (
                    <rect x={cx - slot / 2 + 2} y={PAD.top - 4} width={slot - 4} height={plotH + 4} rx="6" fill="#f7fee7" />
                  )}
                  <text x={cx} y={H - 8} textAnchor="middle" fontSize="10" fill={m === highlight ? '#3f6212' : '#666'} fontWeight={m === highlight ? 600 : 400}>
                    {monthShort(m)}
                  </text>
                  {total === 0 ? (
                    <text x={cx} y={y(0) - 6} textAnchor="middle" fontSize="9" fill="#a3a3a3">sin datos</text>
                  ) : (
                    <>
                      <clipPath id={`${uid}-col-${i}`}>
                        <path d={columnClip(x0, y(1), barW, plotH)} />
                      </clipPath>
                      <g clipPath={`url(#${uid}-col-${i})`}>
                        {STACK_ORDER.map((band) => {
                          const count = b[band];
                          if (!count) return null;
                          const from = acc;
                          acc += count / total;
                          const top = y(acc);
                          const height = y(from) - top - (acc < 0.9999 ? GAP : 0);
                          return height > 0 ? <rect key={band} x={x0} y={top} width={barW} height={height} fill={SIGMA_BAND_COLOR[band]} /> : null;
                        })}
                      </g>
                    </>
                  )}
                  {/* Zona de interacción del mes completo, más grande que la columna. */}
                  <rect
                    x={cx - slot / 2}
                    y={PAD.top}
                    width={slot}
                    height={plotH + PAD.bottom}
                    fill="transparent"
                    className={onSelectMonth && total ? 'cursor-pointer' : undefined}
                    tabIndex={total ? 0 : -1}
                    aria-label={`${monthShort(m)}: ${total} evaluados`}
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    onClick={() => total && onSelectMonth?.(m)}
                  />
                </g>
              );
            })}
          </svg>
          {hovered && hover !== null && totalOf(hovered) > 0 && (
            <div
              className="pointer-events-none absolute top-2 z-10 w-44 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
              style={{ left: `clamp(0px, calc(${((PAD.left + slot * hover + slot) / W) * 100}% + 6px), calc(100% - 11rem))` }}
            >
              <p className="mb-1 font-semibold text-slate-800">{monthShort(months[hover]!)} · {totalOf(hovered)} evaluados</p>
              {SIGMA_BANDS.map((band) => (
                <p key={band} className="flex items-center justify-between gap-2 text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm" style={{ background: SIGMA_BAND_COLOR[band] }} /> {band}
                  </span>
                  <span className="tabular-nums text-slate-800">{hovered[band]}</span>
                </p>
              ))}
              {onSelectMonth && <p className="mt-1 text-[10px] text-slate-400">Clic: usar como mes de corte</p>}
            </div>
          )}
        </div>
      )}
    </figure>
  );
};
