import { AlertOctagon, ChevronRight, CircleAlert, CircleCheck, CircleDashed, PenLine, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { qCard } from '../../quality/ui/qualityStyles';
import { fixed, monthShort } from './dashboardStyles';
import {
  SIGMA_BANDS,
  SIGMA_BAND_COLOR,
  pctOf,
  type AttentionItem,
  type Bands,
  type ScopeSummary,
  type Severity,
} from './overviewModel';
import { AreaTag } from '../ui/AreaLabel';

/** Tarjeta de un panel del tablero: título, contenido y, al pie, qué muestra y cómo se lee. */
export const PanelCard = ({ title, description, children, className = '', actions }: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
  actions?: ReactNode;
}) => (
  <section className={`${qCard} space-y-3 p-5 ${className}`}>
    <header className="flex flex-wrap items-start justify-between gap-2">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      {actions}
    </header>
    {children}
    {description && <footer className="border-t border-slate-100 pt-2.5 text-xs leading-relaxed text-slate-600">{description}</footer>}
  </section>
);

/** Qué significa la barra de colores de los comparativos. */
export const BAND_BAR_HELP = 'La barra reparte los analitos por categoría de sigma: azul, excelente o muy bueno; gris, bueno; naranja y rojo, menor a 4.';

/** Barra fina de la distribución de sigma (sin texto: las cifras van en la tabla y el título). */
export const SigmaBandBar = ({ bands }: { bands: Bands }) => {
  const total = SIGMA_BANDS.reduce((sum, b) => sum + bands[b], 0);
  if (!total) return <span className="text-xs text-slate-400">Sin evaluar</span>;
  const title = SIGMA_BANDS.filter((b) => bands[b]).map((b) => `${b}: ${bands[b]}`).join(' · ');
  return (
    <span className="flex h-2.5 w-full min-w-[96px] gap-[2px] overflow-hidden rounded-[3px]" title={title} aria-label={title} role="img">
      {SIGMA_BANDS.map((band) =>
        bands[band] ? (
          <span key={band} style={{ flexGrow: bands[band], background: SIGMA_BAND_COLOR[band] }} className="h-full" />
        ) : null,
      )}
    </span>
  );
};

// Ruta de navegación ----------------------------------------------------------------

export interface Crumb {
  label: string;
  /** El nivel es un área: lleva su ícono y color. */
  isArea?: boolean;
  onClick?: () => void;
}

export const DrillBreadcrumb = ({ crumbs }: { crumbs: Crumb[] }) => (
  <nav aria-label="Nivel del tablero" className="flex flex-wrap items-center gap-1 text-sm">
    {crumbs.map((crumb, i) => {
      const last = i === crumbs.length - 1;
      return (
        <span key={`${crumb.label}-${i}`} className="inline-flex items-center gap-1">
          {i > 0 && <ChevronRight size={14} className="text-slate-300" />}
          {last || !crumb.onClick ? (
            <span className={last ? 'font-semibold text-slate-900' : 'text-slate-500'} aria-current={last ? 'page' : undefined}>
              {crumb.isArea ? <AreaTag area={crumb.label} /> : crumb.label}
            </span>
          ) : (
            <button type="button" className="font-medium text-lime-700 hover:underline" onClick={crumb.onClick}>
              {crumb.isArea ? <AreaTag area={crumb.label} /> : crumb.label}
            </button>
          )}
        </span>
      );
    })}
  </nav>
);

// Analitos que requieren atención -----------------------------------------------------

const SEVERITY_STYLE: Record<Severity, { className: string; icon: ReactNode }> = {
  critical: { className: 'bg-red-50 text-red-800 ring-red-200', icon: <AlertOctagon size={11} /> },
  serious: { className: 'bg-orange-50 text-orange-800 ring-orange-200', icon: <TriangleAlert size={11} /> },
  warning: { className: 'bg-amber-50 text-amber-800 ring-amber-200', icon: <CircleAlert size={11} /> },
};

interface AttentionProps {
  items: AttentionItem[];
  /** Muestra la sede (panorama de todas las sedes). */
  showBranch: boolean;
  onSelect: (item: AttentionItem) => void;
  limit?: number;
}

export const AttentionList = ({ items, showBranch, onSelect, limit = 8 }: AttentionProps) => {
  if (!items.length) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-lime-50 px-3 py-3 text-sm text-lime-900">
        <CircleCheck size={16} /> Ningún analito requiere atención en el mes de corte.
      </p>
    );
  }
  return (
    <div className="space-y-1">
      <ul className="divide-y divide-slate-100">
        {items.slice(0, limit).map((item) => (
          <li key={item.analyte.branch_analyte_id}>
            <button
              type="button"
              className="flex w-full items-start justify-between gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-slate-50"
              onClick={() => onSelect(item)}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-900">{item.analyte.analyte_name}</span>
                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-slate-500">
                  <AreaTag area={item.analyte.area_name} />
                  {showBranch && <span className="truncate">{item.analyte.branch_name}</span>}
                </span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {item.reasons.map((r) => (
                    <span
                      key={r.label}
                      className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ring-1 ${SEVERITY_STYLE[r.severity].className}`}
                    >
                      {SEVERITY_STYLE[r.severity].icon} {r.label}
                    </span>
                  ))}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5 pt-0.5 text-sm tabular-nums text-slate-800">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: SIGMA_BAND_COLOR[item.cell.sigma_label] }} aria-hidden="true" />
                σ {fixed(item.cell.sigma)}
                <ChevronRight size={14} className="text-slate-300" />
              </span>
            </button>
          </li>
        ))}
      </ul>
      {items.length > limit && <p className="px-2 text-[11px] text-slate-400">y {items.length - limit} más con motivos de menor gravedad.</p>}
    </div>
  );
};

// Tabla por sede o por área -----------------------------------------------------------

export interface ScopeRow {
  key: string;
  label: ReactNode;
  summary: ScopeSummary;
  /** Estado del registro del mes de corte (por área), o «x de y» (por sede). */
  records?: ReactNode;
}

const ClosureLabel = ({ status }: { status: 'NONE' | 'SIGNING' | 'CLOSED' | null }) =>
  status === 'CLOSED' ? (
    <span className="inline-flex items-center gap-1 text-lime-700"><CircleCheck size={13} /> Firmado</span>
  ) : status === 'SIGNING' ? (
    <span className="inline-flex items-center gap-1 text-amber-700"><PenLine size={13} /> En firma</span>
  ) : (
    <span className="inline-flex items-center gap-1 text-slate-400"><CircleDashed size={13} /> Sin firmar</span>
  );

export { ClosureLabel };

interface ScopeTableProps {
  firstColumn: string;
  rows: ScopeRow[];
  month: string | null;
  onSelect: (key: string) => void;
}

/** Comparativo por sede o por área: un renglón por grupo, clic para bajar de nivel. */
export const ScopeTable = ({ firstColumn, rows, month, onSelect }: ScopeTableProps) => {
  const cut = month ? monthShort(month) : '—';
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
          <tr className="border-b border-slate-100">
            <th className="px-3 py-2 text-left">{firstColumn}</th>
            <th className="px-2 py-2 text-right">Analitos</th>
            <th className="px-2 py-2 text-right" title="Analitos evaluados en el mes de corte / analitos activos">Evaluados {cut}</th>
            <th className="w-[22%] px-2 py-2 text-left">Sigma {cut}</th>
            <th className="px-2 py-2 text-right" title="Analitos aceptables en el mes de corte">% A {cut}</th>
            <th className="px-2 py-2 text-right" title="Analito-mes aceptables en el año">% A año</th>
            <th className="px-2 py-2 text-right"><span className="normal-case">σ</span> &lt; 4 {cut}</th>
            <th className="px-2 py-2 text-right" title="Seguimientos sin cerrar en el año (de ellos, fichas de incumplimiento)">Seguim.</th>
            <th className="px-2 py-2 text-left">Registro {cut}</th>
            <th className="w-6" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {rows.map(({ key, label, summary: s, records }) => {
            const pctCut = pctOf(s.acceptable, s.evaluated);
            const pctYear = pctOf(s.yearAcceptable, s.yearEvaluated);
            return (
              <tr key={key} className="cursor-pointer transition hover:bg-lime-50/50" onClick={() => onSelect(key)}>
                <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-900">{label}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{s.active}</td>
                <td className={`px-2 py-2.5 text-right tabular-nums ${s.evaluated < s.active ? 'text-amber-700' : ''}`}>
                  {s.evaluated} / {s.active}
                </td>
                <td className="px-2 py-2.5"><SigmaBandBar bands={s.bands} /></td>
                <td className={`px-2 py-2.5 text-right tabular-nums ${pctCut !== null && pctCut < 100 ? 'font-semibold text-red-700' : ''}`}>
                  {pctCut === null ? '—' : `${pctCut} %`}
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums">{pctYear === null ? '—' : `${pctYear} %`}</td>
                <td className={`px-2 py-2.5 text-right tabular-nums ${s.sigmaBelow4 ? 'font-semibold text-orange-700' : ''}`}>{s.sigmaBelow4}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">
                  {s.followupsOpen}
                  {s.nonconformities > 0 && <span className="ml-1 text-[11px] text-red-700">({s.nonconformities} inc.)</span>}
                </td>
                <td className="whitespace-nowrap px-2 py-2.5 text-xs">{records ?? '—'}</td>
                <td className="pr-3 text-slate-300"><ChevronRight size={15} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
