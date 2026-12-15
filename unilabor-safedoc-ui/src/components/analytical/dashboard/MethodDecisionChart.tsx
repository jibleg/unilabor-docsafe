import { Table2 } from 'lucide-react';
import { useState } from 'react';
import type { SigmaLabelText } from '../../../api/service.api-analytical';
import { fixed } from './dashboardStyles';
import { SIGMA_BAND_COLOR, type DecisionPoint } from './overviewModel';

export interface DecisionItem extends DecisionPoint {
  id: number;
  label: string;
  sigma: number;
  sigma_label: SigmaLabelText;
}

interface Props {
  items: DecisionItem[];
  onSelect?: (id: number) => void;
}

const W = 640;
const H = 330;
const PAD = { top: 14, right: 18, bottom: 40, left: 46 };
const SIGMA_LINES = [2, 3, 4, 5, 6];

/**
 * Gráfica de decisión del método normalizada (seis sigma): eje X = CV / ETp (%),
 * eje Y = |sesgo| / ETp (%). Cada recta es una sigma; lo que queda abajo a la
 * izquierda de la recta 6 es clase mundial y lo que cae arriba de la recta 4 pide
 * más reglas de control (no reprueba, ANA-PRC-003). Se rotulan los que tienen σ < 4 y el de
 * menor sigma; el resto, al pasar el mouse o en la tabla.
 */
export const MethodDecisionChart = ({ items, onSelect }: Props) => {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  // Hasta un poco más allá de la recta σ3 (x = 33): así los puntos no quedan apretados en la esquina.
  const maxX = Math.min(100, Math.max(40, Math.ceil((Math.max(0, ...items.map((i) => i.x)) + 5) / 10) * 10));
  const maxY = Math.min(100, Math.max(60, Math.ceil((Math.max(0, ...items.map((i) => i.y)) + 10) / 20) * 20));
  const lowest = items.reduce<DecisionItem | null>((min, i) => (!min || i.sigma < min.sigma ? i : min), null);
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  // Sin recortar para las rectas y la zona (las recorta el clipPath); los puntos se acotan al borde.
  const lx = (v: number) => PAD.left + (v / maxX) * plotW;
  const ly = (v: number) => PAD.top + (1 - v / maxY) * plotH;
  const sx = (v: number) => lx(Math.min(v, maxX));
  const sy = (v: number) => ly(Math.min(v, maxY));
  const hovered = items.find((i) => i.id === hover) ?? null;
  const sorted = [...items].sort((a, b) => a.sigma - b.sigma);

  return (
    <figure className="space-y-3">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          Color = categoría de sigma. Llevan nombre los de sigma menor a 4 y el más bajo.
        </span>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-50"
          aria-pressed={asTable}
          onClick={() => setAsTable((v) => !v)}
        >
          <Table2 size={12} /> {asTable ? 'Gráfica' : 'Tabla'}
        </button>
      </figcaption>

      {asTable ? (
        <div className="max-h-[330px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-white text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
              <tr className="border-b border-slate-100">
                <th className="px-2 py-1.5 text-left">Analito</th>
                <th className="px-2 py-1.5 text-right">CV / ETp %</th>
                <th className="px-2 py-1.5 text-right">Sesgo / ETp %</th>
                <th className="px-2 py-1.5 text-right">Sigma</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 tabular-nums">
              {sorted.map((item) => (
                <tr key={item.id} className={onSelect ? 'cursor-pointer hover:bg-slate-50' : undefined} onClick={() => onSelect?.(item.id)}>
                  <td className="px-2 py-1 font-medium text-slate-700">{item.label}</td>
                  <td className="px-2 py-1 text-right">{fixed(item.x)}</td>
                  <td className="px-2 py-1 text-right">{fixed(item.y)}</td>
                  <td className="px-2 py-1 text-right">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: SIGMA_BAND_COLOR[item.sigma_label] }} />
                      {fixed(item.sigma)} · {item.sigma_label}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Gráfica de decisión del método (seis sigma)">
            <defs>
              <clipPath id="mdc-plot">
                <rect x={PAD.left} y={PAD.top} width={plotW} height={plotH} />
              </clipPath>
            </defs>
            {/* Zona con sigma menor a 4 (sobre la recta σ 4), apenas sugerida. */}
            <path
              d={`M${lx(0)},${ly(100)}L${lx(25)},${ly(0)}L${lx(maxX)},${ly(0)}L${lx(maxX)},${ly(100)}Z`}
              fill="#fef2f2"
              clipPath="url(#mdc-plot)"
            />
            {Array.from({ length: maxY / 20 + 1 }, (_, i) => i * 20).map((t) => (
              <g key={`y${t}`}>
                <line x1={PAD.left} x2={W - PAD.right} y1={sy(t)} y2={sy(t)} stroke={t === 0 ? '#c2c2c2' : '#ececec'} />
                <text x={PAD.left - 6} y={sy(t) + 3} textAnchor="end" fontSize="9" fill="#666">{t}</text>
              </g>
            ))}
            {Array.from({ length: maxX / 10 + 1 }, (_, i) => i * 10).map((t) => (
              <g key={`x${t}`}>
                <line x1={sx(t)} x2={sx(t)} y1={PAD.top} y2={PAD.top + plotH} stroke={t === 0 ? '#c2c2c2' : '#f3f3f3'} />
                <text x={sx(t)} y={PAD.top + plotH + 13} textAnchor="middle" fontSize="9" fill="#666">{t}</text>
              </g>
            ))}
            <text x={PAD.left + plotW / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="#666">CV / ETp (%) — imprecisión</text>
            <text x={12} y={PAD.top + plotH / 2} textAnchor="middle" fontSize="10" fill="#666" transform={`rotate(-90 12 ${PAD.top + plotH / 2})`}>
              |Sesgo| / ETp (%)
            </text>
            <g clipPath="url(#mdc-plot)">
              {SIGMA_LINES.map((s) => (
                <line
                  key={s}
                  x1={lx(0)}
                  y1={ly(100)}
                  x2={lx(100 / s)}
                  y2={ly(0)}
                  stroke={s === 4 ? '#b91c1c' : '#a3a3a3'}
                  strokeWidth={s === 4 ? 1.5 : 1}
                />
              ))}
            </g>
            {SIGMA_LINES.filter((s) => 100 / s <= maxX).map((s) => (
              <text key={`l${s}`} x={sx(100 / s) + 3} y={sy(0) - 4} fontSize="9" fill={s === 4 ? '#b91c1c' : '#666'} fontWeight={s === 4 ? 600 : 400}>
                σ{s}
              </text>
            ))}
            {items.map((item) => {
              const cx = sx(item.x);
              const cy = sy(item.y);
              const showLabel = item.sigma < 4 || item.id === hover || item.id === lowest?.id;
              return (
                <g key={item.id}>
                  <circle cx={cx} cy={cy} r={5.5} fill={SIGMA_BAND_COLOR[item.sigma_label]} stroke="#fff" strokeWidth="2" />
                  {showLabel && (
                    <text x={cx + 8} y={cy + 3} fontSize="10" fill="#191919" fontWeight={600} paintOrder="stroke" stroke="#fff" strokeWidth="3">
                      {item.label}
                    </text>
                  )}
                  {/* Zona de interacción de 24 px alrededor del punto. */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={12}
                    fill="transparent"
                    className={onSelect ? 'cursor-pointer' : undefined}
                    tabIndex={0}
                    aria-label={`${item.label}: sigma ${fixed(item.sigma)}`}
                    onMouseEnter={() => setHover(item.id)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(item.id)}
                    onBlur={() => setHover(null)}
                    onClick={() => onSelect?.(item.id)}
                  />
                </g>
              );
            })}
          </svg>
          {hovered && (
            <div
              className="pointer-events-none absolute z-10 w-48 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
              style={{
                left: `clamp(0px, calc(${(sx(hovered.x) / W) * 100}% + 12px), calc(100% - 12rem))`,
                top: `calc(${(sy(hovered.y) / H) * 100}% + 10px)`,
              }}
            >
              <p className="font-semibold text-slate-800">{hovered.label}</p>
              <p className="text-slate-600">Sigma {fixed(hovered.sigma)} · {hovered.sigma_label}</p>
              <p className="text-slate-500">CV/ETp {fixed(hovered.x)} % · Sesgo/ETp {fixed(hovered.y)} %</p>
              {onSelect && <p className="mt-1 text-[10px] text-slate-400">Clic: ver el analito</p>}
            </div>
          )}
        </div>
      )}
    </figure>
  );
};
