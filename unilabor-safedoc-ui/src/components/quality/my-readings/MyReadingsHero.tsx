import { ArrowRight, BookOpenCheck, PenLine, ShieldCheck } from 'lucide-react';
import type { MyReading } from '../../../types/models';
import { moduleVisuals } from '../../brand/moduleVisuals';
import { deadlineInfo, greeting, pagesPercent, type MyReadingsSummary } from './myReadings.helpers';

const QUALITY = moduleVisuals.QUALITY;

interface MyReadingsHeroProps {
  name: string | null;
  summary: MyReadingsSummary;
  /** La lectura que conviene atender primero (o null si no hay pendientes). */
  next: MyReading | null;
  now: number;
  onContinue: (reading: MyReading) => void;
}

/** Anillo de avance: % de lecturas firmadas. */
const ProgressRing = ({ percent }: { percent: number }) => {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="relative h-36 w-36 shrink-0">
      <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="64" cy="64" r={radius} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="10" />
        <circle
          cx="64"
          cy="64"
          r={radius}
          fill="none"
          stroke="white"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - percent / 100)}
          className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <span className="text-3xl font-bold leading-none tabular-nums">{percent}%</span>
        <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/75">firmado</span>
      </div>
    </div>
  );
};

/** Encabezado del tablero: saludo, avance general y la siguiente lectura sugerida. */
export const MyReadingsHero = ({ name, summary, next, now, onContinue }: MyReadingsHeroProps) => {
  const pending = summary.total - summary.signed;
  const firstName = name?.trim().split(/\s+/)[0] ?? '';
  const nextDeadline = next ? deadlineInfo(next, now) : null;

  return (
    <section
      className="relative overflow-hidden rounded-[28px] p-6 text-white shadow-xl sm:p-8"
      style={{ background: `linear-gradient(135deg, ${QUALITY.from} 0%, ${QUALITY.to} 70%, #0a5c58 100%)`, boxShadow: `0 24px 48px -24px ${QUALITY.glow}` }}
    >
      {/* Brillos decorativos */}
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-white/5 blur-3xl" />

      <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <ProgressRing percent={summary.rate} />
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-white/70">Sala de lectura · SGC</p>
            <h1 className="mt-1.5 text-2xl font-bold leading-tight sm:text-3xl">
              {greeting(now)}
              {firstName ? `, ${firstName}` : ''}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/85">
              {summary.total === 0
                ? 'No tienes documentos asignados por ahora.'
                : pending === 0
                  ? `Estás al día: firmaste las ${summary.total} lecturas que tienes asignadas.`
                  : `Tienes ${pending} ${pending === 1 ? 'documento pendiente' : 'documentos pendientes'} de ${summary.total}. Lee cada uno completo y fírmalo antes de que venza.`}
            </p>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-[11px] font-medium text-white/85 ring-1 ring-white/20">
              <ShieldCheck size={13} /> Tu firma queda como constancia en el repositorio de Calidad
            </p>
          </div>
        </div>

        {next && nextDeadline ? (
          <div className="w-full rounded-2xl bg-white/12 p-4 ring-1 ring-white/25 backdrop-blur-md lg:w-80">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">
              {next.status === 'read' ? 'Lista para firmar' : 'Continúa con'}
            </p>
            <p className="mt-1.5 line-clamp-2 text-sm font-semibold leading-snug" title={next.document_title}>
              {next.document_title}
            </p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-white" style={{ width: `${pagesPercent(next)}%` }} />
            </div>
            <p className="mt-1.5 flex justify-between text-[11px] text-white/80">
              <span className="tabular-nums">
                {next.pages_seen_count}/{next.pages_total} pág.
              </span>
              <span>{nextDeadline.label}</span>
            </p>
            <button
              type="button"
              onClick={() => onContinue(next)}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#0b7a75] shadow-lg shadow-black/10 transition hover:-translate-y-0.5 hover:shadow-xl"
            >
              {next.status === 'read' ? <PenLine size={15} /> : <BookOpenCheck size={15} />}
              {next.status === 'read' ? 'Firmar ahora' : next.pages_seen_count > 0 ? 'Continuar lectura' : 'Empezar a leer'}
              <ArrowRight size={15} />
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
};
