import { CalendarRange, CheckCircle2, Clock3, Lock } from 'lucide-react';
import type { Allotment, Semester } from '../../../../types/vacations';
import { WINDOW_LABELS, windowRangeText } from '../vacationFormat';
import { DayBar } from './DayBar';
import { fmtDays, useCountUp } from './useCountUp';
import { HALF_COLORS } from './vacationPalette';

interface SemesterTileProps {
  semester: Semester;
  allotment: Allotment | null;
  selected: boolean;
  delay: number;
  onSelect: () => void;
}

const WINDOW_ICON = { open: CheckCircle2, closed: Lock, draft: Clock3 } as const;

/** Tarjeta de un semestre: dias libres que cuentan, reparto del cupo y estado de la ventana; se elige en el paso 1 de la solicitud. */
export const SemesterTile = ({ semester, allotment, selected, delay, onSelect }: SemesterTileProps) => {
  const [from, to] = HALF_COLORS[semester.half];
  const counted = useCountUp(allotment?.eligible ? allotment.available_days : 0);
  const quota = allotment ? allotment.quota_days + allotment.carried_in_days + allotment.adjustment_days + allotment.transfer_days : 0;
  const WindowIcon = WINDOW_ICON[semester.window_status];
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`myv-rise group relative overflow-hidden rounded-3xl bg-white text-left shadow-xl transition duration-300 hover:-translate-y-1 hover:shadow-2xl ${
        selected ? '-translate-y-1 ring-4' : 'ring-1 ring-[rgba(0,65,106,0.06)]'
      }`}
      style={{ animationDelay: `${delay}ms`, ['--tw-ring-color' as string]: selected ? `${from}88` : undefined, boxShadow: selected ? `0 22px 40px -22px ${to}` : undefined }}
    >
      <div className="relative overflow-hidden px-5 pb-4 pt-5 text-white" style={{ background: `linear-gradient(130deg, ${from}, ${to})` }}>
        <span className="myv-float pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-white/15" aria-hidden="true" />
        <div className="relative flex items-start justify-between gap-2">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-white/90">
              <CalendarRange size={14} aria-hidden="true" /> {semester.label}
            </p>
            {allotment?.eligible ? (
              <p className="mt-2 flex items-baseline gap-1.5">
                <span className="text-5xl font-black tabular-nums leading-none">{fmtDays(counted)}</span>
                <span className="text-sm font-semibold text-white/90">libres</span>
              </p>
            ) : (
              <p className="mt-2 text-sm font-semibold text-white/90">{allotment ? 'Aún sin vacaciones' : 'Cupo por calcular'}</p>
            )}
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${
              semester.window_status === 'open' ? 'bg-emerald-400/90 text-emerald-950' : 'bg-white/20 text-white'
            }`}
          >
            {semester.window_status === 'open' ? <span className="myv-ping h-1.5 w-1.5 rounded-full bg-emerald-950" aria-hidden="true" /> : <WindowIcon size={12} aria-hidden="true" />}
            {WINDOW_LABELS[semester.window_status]}
          </span>
        </div>
      </div>
      <div className="space-y-3 px-5 py-4">
        {allotment?.eligible ? (
          <>
            <p className="text-xs text-[var(--unilabor-neutral)]">
              Cupo del semestre <b className="text-[var(--unilabor-ink)]">{fmtDays(quota)}</b> días
              {allotment.collective_days > 0 ? ` · ${fmtDays(allotment.collective_days)} colectivo(s) aparte` : ''}
            </p>
            <DayBar
              segments={[
                { key: 'used', label: 'Usados', value: allotment.used_days },
                { key: 'collective', label: 'Colectivos', value: allotment.collective_days },
                { key: 'pending', label: 'En análisis', value: allotment.pending_days },
                { key: 'available', label: 'Libres', value: Math.max(0, allotment.available_days) },
              ]}
            />
          </>
        ) : (
          <p className="text-xs text-[var(--unilabor-neutral)]">
            {allotment ? 'Sin vacaciones en este semestre: aún no cumples un año de servicio.' : 'Recursos Humanos aún no abre la ventana de este semestre.'}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold" style={{ color: to }}>
            {semester.window_opens_on ? `Ventana ${windowRangeText(semester)}` : ''}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-bold transition ${selected ? 'text-white' : 'text-[var(--unilabor-neutral)] group-hover:text-[var(--unilabor-ink)]'}`}
            style={{ background: selected ? to : 'rgba(191,212,230,0.35)' }}
          >
            {selected ? 'Elegido' : 'Elegir'}
          </span>
        </div>
      </div>
    </button>
  );
};
