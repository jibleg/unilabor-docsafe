import { useState } from 'react';
import { BadgeCheck, CalendarDays, FileCheck2, RefreshCw } from 'lucide-react';
import { useCountUp } from '../../attendance/vacations/my/useCountUp';
import { greeting } from '../my-readings/myReadings.helpers';
import { QUALITY, qualityGradient } from '../ui/qualityStyles';

interface QualityDashboardHeroProps {
  userName: string | null;
  /** null: la persona no tiene acceso a Documentos. */
  activeDocuments: number | null;
  loading: boolean;
  onRefresh: () => void;
}

const todayLabel = (now: number): string => {
  const label = new Date(now).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
};

/** Hero del panel de Calidad: degradado teal con auroras en movimiento y el total de documentos vigentes. */
export const QualityDashboardHero = ({ userName, activeDocuments, loading, onRefresh }: QualityDashboardHeroProps) => {
  const [now] = useState(() => Date.now());
  const shown = Math.round(useCountUp(activeDocuments ?? 0, 1200));
  const firstName = userName?.trim().split(/\s+/)[0] ?? '';
  return (
    <section
      className="myv-rise relative isolate overflow-hidden rounded-3xl px-6 py-7 text-white sm:px-8 sm:py-8"
      style={{ background: qualityGradient(125), boxShadow: `0 30px 60px -30px ${QUALITY.glow}` }}
    >
      <div className="q-aurora pointer-events-none absolute -right-24 -top-28 -z-10 h-80 w-80 rounded-full bg-cyan-300/35 blur-3xl" aria-hidden />
      <div className="q-aurora-slow pointer-events-none absolute -bottom-32 left-1/4 -z-10 h-72 w-96 rounded-full bg-emerald-300/25 blur-3xl" aria-hidden />
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.12]"
        style={{
          backgroundImage: 'linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
          maskImage: 'radial-gradient(ellipse at 70% 30%, black 10%, transparent 70%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 70% 30%, black 10%, transparent 70%)',
        }}
        aria-hidden
      />
      <BadgeCheck className="myv-float pointer-events-none absolute right-10 top-6 -z-10 text-white/10" size={150} strokeWidth={1} aria-hidden />

      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0 max-w-xl">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] ring-1 ring-white/25 backdrop-blur">
            <BadgeCheck size={13} /> Sistema de Gestión de Calidad · ISO 15189
          </p>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-[34px]">
            {greeting(now)}
            {firstName ? `, ${firstName}` : ''}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-white/80">
            Documentos controlados, lecturas con firma y trazabilidad del SGC en un solo lugar.
          </p>
          <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-white/70">
            <CalendarDays size={14} /> {todayLabel(now)}
          </p>
        </div>

        <div className="flex items-stretch gap-3">
          {activeDocuments !== null && <div className="q-sheen rounded-2xl bg-white/15 px-5 py-4 ring-1 ring-white/25 backdrop-blur-md transition duration-300 hover:bg-white/20">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/75">
              <FileCheck2 size={14} /> Documentos vigentes
            </p>
            <p className="mt-1 text-4xl font-semibold tabular-nums tracking-tight">{shown.toLocaleString('es-MX')}</p>
          </div>}
          <button
            type="button"
            onClick={onRefresh}
            className="self-start rounded-xl bg-white/15 p-2.5 ring-1 ring-white/25 backdrop-blur transition hover:bg-white/25"
            title="Actualizar"
            aria-label="Actualizar"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>
    </section>
  );
};
