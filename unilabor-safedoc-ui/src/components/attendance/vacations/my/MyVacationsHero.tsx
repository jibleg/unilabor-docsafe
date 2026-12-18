import { Bell, CalendarHeart, FileBadge, Palmtree, RefreshCw, ShieldCheck, Sun } from 'lucide-react';
import type { YearSummary } from '../../../../types/vacations';
import { fmtDate } from '../vacationFormat';
import { DayBar } from './DayBar';
import { fmtDays, useCountUp } from './useCountUp';
import { ATTENDANCE_COLORS } from './vacationPalette';

interface MyVacationsHeroProps {
  fullName: string;
  hireDate: string | null;
  privileged: boolean;
  year: number;
  summary: YearSummary | undefined;
  /** Proximo dia de vacaciones aprobado del semestre a la vista (si hay). */
  nextVacation: string | null;
  unreadNotices: number;
  loading: boolean;
  /** Abre el aviso de privacidad firmado; sin firma no se ofrece. */
  onPrivacy?: () => void;
  onNotices: () => void;
  onCertificate: () => void;
  onRefresh: () => void;
}

const glassButton =
  'relative inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15 text-white ring-1 ring-white/30 backdrop-blur transition hover:scale-105 hover:bg-white/25 active:scale-95';

/** Encabezado de Mis vacaciones: degradado del modulo, saldo del año que cuenta hacia su valor y reparto de los dias. */
export const MyVacationsHero = ({
  fullName,
  hireDate,
  privileged,
  year,
  summary,
  nextVacation,
  unreadNotices,
  loading,
  onPrivacy,
  onNotices,
  onCertificate,
  onRefresh,
}: MyVacationsHeroProps) => {
  const available = summary?.available_days ?? 0;
  const counted = useCountUp(available);
  const total = summary?.total_days ?? 0;
  return (
    <header
      className="myv-rise relative overflow-hidden rounded-3xl p-6 text-white shadow-2xl sm:p-8"
      style={{
        background: `radial-gradient(circle at 85% 15%, rgba(253,186,116,0.55), transparent 45%), linear-gradient(125deg, ${ATTENDANCE_COLORS[0]} 0%, ${ATTENDANCE_COLORS[1]} 55%, #6d28d9 100%)`,
        boxShadow: `0 24px 48px -24px ${ATTENDANCE_COLORS[1]}`,
      }}
    >
      {/* Decoracion: sol que gira lento, palmera y burbujas flotantes. */}
      <Sun className="myv-spin pointer-events-none absolute -right-6 -top-6 text-amber-200/40" size={150} aria-hidden="true" />
      <Palmtree className="myv-sway pointer-events-none absolute -bottom-4 right-6 text-white/15 sm:right-24" size={170} aria-hidden="true" />
      <span className="myv-float pointer-events-none absolute left-[42%] top-6 h-16 w-16 rounded-full bg-white/10 blur-sm" aria-hidden="true" />
      <span className="myv-float pointer-events-none absolute bottom-6 left-[60%] h-8 w-8 rounded-full bg-amber-200/25" style={{ animationDelay: '1.2s' }} aria-hidden="true" />

      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-widest ring-1 ring-white/25 backdrop-blur">
            <Palmtree size={13} aria-hidden="true" /> Mis vacaciones
          </p>
          <h1 className="mt-3 text-2xl font-extrabold leading-tight drop-shadow-sm sm:text-3xl">{fullName}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-white/85">
            {hireDate ? <span>Ingreso {fmtDate(hireDate)}</span> : null}
            {privileged ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 font-semibold">
                <ShieldCheck size={12} aria-hidden="true" /> Privilegio de anticipación corta
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={glassButton} title="Avisos de Recursos Humanos" aria-label="Avisos de Recursos Humanos" onClick={onNotices}>
            <Bell size={18} className={unreadNotices ? 'bell-ring' : ''} aria-hidden="true" />
            {unreadNotices ? (
              <span className="bell-badge-pulse absolute -right-1 -top-1 min-w-5 rounded-full bg-amber-300 px-1 text-[10px] font-bold text-rose-900 shadow">
                {unreadNotices}
              </span>
            ) : null}
          </button>
          <button type="button" className={glassButton} title={`Constancia anual de vacaciones ${year} (art. 81)`} aria-label="Constancia anual" onClick={onCertificate}>
            <FileBadge size={18} aria-hidden="true" />
          </button>
          {onPrivacy ? (
            <button type="button" className={glassButton} title="Mi aviso de privacidad" aria-label="Mi aviso de privacidad" onClick={onPrivacy}>
              <ShieldCheck size={18} aria-hidden="true" />
            </button>
          ) : null}
          <button type="button" className={glassButton} title="Actualizar" aria-label="Actualizar" onClick={onRefresh}>
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="relative mt-6 grid items-end gap-6 lg:grid-cols-[auto_1fr]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-white/80">Te quedan en {year}</p>
          <p className="flex items-baseline gap-2">
            <span className="text-6xl font-black tabular-nums leading-none drop-shadow sm:text-7xl">{fmtDays(counted)}</span>
            <span className="text-lg font-semibold text-white/90">día{available === 1 ? '' : 's'}</span>
          </p>
          <p className="mt-1 text-[11px] text-white/80">de {fmtDays(total)} del año · cada año inicia en 0</p>
        </div>
        <div className="space-y-3 rounded-2xl bg-white/10 p-4 ring-1 ring-white/20 backdrop-blur">
          {summary ? (
            <DayBar
              onColor
              segments={[
                { key: 'used', label: 'Disfrutados', value: summary.used_days },
                { key: 'collective', label: 'Colectivos', value: summary.collective_days },
                { key: 'pending', label: 'En análisis', value: summary.pending_days },
                { key: 'available', label: 'Por elegir', value: Math.max(0, summary.available_days) },
              ]}
            />
          ) : (
            <p className="text-xs text-white/85">Recursos Humanos aún no calcula tus vacaciones de {year}.</p>
          )}
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold">
            <CalendarHeart size={14} aria-hidden="true" />
            {nextVacation ? <>Tus próximas vacaciones: {fmtDate(nextVacation)}</> : 'Elige tus días en el calendario y envíalos a RH.'}
          </p>
        </div>
      </div>
    </header>
  );
};
