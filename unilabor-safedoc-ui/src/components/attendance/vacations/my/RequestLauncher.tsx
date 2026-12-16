import { ArrowRight, Lock, Palmtree } from 'lucide-react';
import type { MyVacationsOverview } from '../../../../types/vacations';
import { RH_COLORS } from './vacationPalette';
import { closedNotice } from './wizard/wizardLogic';

interface RequestLauncherProps {
  overview: MyVacationsOverview;
  onStart: () => void;
}

/** Tarjeta que abre el asistente de solicitud en un modal; resume la ventana vigente. Lleva candado si falta firmar el aviso de privacidad y su bloqueo ya aplica. */
export const RequestLauncher = ({ overview, onStart }: RequestLauncherProps) => {
  const locked = Boolean(overview.pending_privacy_notice?.enforced);
  const open = overview.semesters.filter((item) => item.semester.window_status === 'open');
  const hint =
    open.length > 0
      ? open
          .map((item) =>
            item.semester.window_open_today
              ? `${item.semester.label}: ${item.allotment?.available_days ?? 0} libres`
              : `${item.semester.label}: ${closedNotice(item.semester, overview.today)}`,
          )
          .join(' · ')
      : 'Recursos Humanos aún no abre el periodo para solicitar vacaciones.';

  return (
    <button
      type="button"
      onClick={onStart}
      disabled={locked}
      className="myv-rise group relative flex w-full items-center gap-4 overflow-hidden rounded-3xl px-5 py-4 text-left text-white shadow-sm transition hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-300 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:shadow-sm sm:px-6"
      style={{ background: `linear-gradient(120deg, ${RH_COLORS[0]}, ${RH_COLORS[1]})` }}
    >
      <span className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/10" aria-hidden="true" />
      <span className="pointer-events-none absolute -bottom-12 right-24 h-20 w-20 rounded-full bg-pink-400/50" aria-hidden="true" />
      <span className="relative inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20" aria-hidden="true">
        <Palmtree size={24} />
      </span>
      <span className="relative min-w-0 flex-1">
        <span className="block text-base font-black leading-tight sm:text-lg">Solicitar vacaciones</span>
        <span className="block truncate text-xs font-semibold text-white/85">{locked ? 'Firma el aviso de privacidad para solicitar.' : hint}</span>
      </span>
      <span className="relative inline-flex h-11 shrink-0 items-center gap-2 rounded-2xl bg-white px-4 text-sm font-bold text-violet-700 transition group-enabled:group-hover:translate-x-0.5">
        <span className="hidden sm:inline">{locked ? 'Bloqueado' : 'Iniciar'}</span>
        {locked ? <Lock size={18} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}
      </span>
    </button>
  );
};
