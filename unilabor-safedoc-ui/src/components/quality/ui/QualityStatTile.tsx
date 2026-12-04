import type { LucideIcon } from 'lucide-react';
import { useCountUp } from '../../attendance/vacations/my/useCountUp';
import { rise } from './qualityStyles';

export type StatTone = 'teal' | 'emerald' | 'slate' | 'amber' | 'rose' | 'sky';

const TONES: Record<StatTone, { chip: string; glow: string; active: string }> = {
  teal: { chip: 'bg-teal-500/10 text-teal-700 ring-teal-600/15', glow: 'group-hover:bg-teal-400/25', active: 'ring-teal-500/50' },
  emerald: { chip: 'bg-emerald-500/10 text-emerald-700 ring-emerald-600/15', glow: 'group-hover:bg-emerald-400/25', active: 'ring-emerald-500/50' },
  slate: { chip: 'bg-slate-500/10 text-slate-600 ring-slate-500/15', glow: 'group-hover:bg-slate-400/25', active: 'ring-slate-400/60' },
  amber: { chip: 'bg-amber-500/10 text-amber-700 ring-amber-600/15', glow: 'group-hover:bg-amber-400/25', active: 'ring-amber-500/50' },
  rose: { chip: 'bg-rose-500/10 text-rose-700 ring-rose-600/15', glow: 'group-hover:bg-rose-400/25', active: 'ring-rose-500/50' },
  sky: { chip: 'bg-sky-500/10 text-sky-700 ring-sky-600/15', glow: 'group-hover:bg-sky-400/25', active: 'ring-sky-500/50' },
};

interface QualityStatTileProps {
  icon: LucideIcon;
  label: string;
  value: number;
  tone?: StatTone;
  hint?: string;
  index?: number;
  /** Con onClick, la tarjeta se vuelve un filtro (botón). */
  onClick?: () => void;
  active?: boolean;
}

/** Indicador con cifra animada, superficie de vidrio y halo de color al pasar el cursor. */
export const QualityStatTile = ({ icon: Icon, label, value, tone = 'teal', hint, index = 0, onClick, active = false }: QualityStatTileProps) => {
  const shown = Math.round(useCountUp(value, 1000));
  const palette = TONES[tone];
  const content = (
    <>
      <span className={`pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-transparent blur-2xl transition duration-500 ${palette.glow}`} aria-hidden />
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 transition duration-300 group-hover:scale-110 ${palette.chip}`}>
        <Icon size={19} strokeWidth={1.8} />
      </span>
      <span className="min-w-0 text-left">
        <span className="block text-2xl font-semibold leading-none tracking-tight text-slate-900 tabular-nums">{shown.toLocaleString('es-MX')}</span>
        <span className="mt-1 block truncate text-xs font-medium text-slate-500">{label}</span>
        {hint && <span className="block truncate text-[11px] text-slate-400">{hint}</span>}
      </span>
    </>
  );
  const className = `myv-rise q-sheen group relative flex items-center gap-3.5 rounded-2xl border border-white/80 bg-white/70 p-4 ring-1 backdrop-blur-xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_30px_-20px_rgba(15,23,42,0.2)] transition duration-300 hover:-translate-y-0.5 ${
    active ? palette.active : 'ring-slate-900/[0.04]'
  }`;
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={active} className={`${className} w-full`} style={rise(index, 80, 70)}>
      {content}
    </button>
  ) : (
    <div className={className} style={rise(index, 80, 70)}>
      {content}
    </div>
  );
};
