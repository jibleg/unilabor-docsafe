import { ArrowUpRight, BookOpen } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ReadingStatusCounts } from '../../../types/models';
import { STATUS_SEGMENTS, signedRate } from '../reading-room/board/readingBoard.helpers';
import { qCard } from '../ui/qualityStyles';
import { ProgressRing } from './ProgressRing';

interface ReadingRoomSnapshotProps {
  counts: ReadingStatusCounts | null;
  people: number;
  delay: number;
}

/** Resumen de la Sala de lectura (lecturas de Calidad) con anillo de avance y barra por estado. */
export const ReadingRoomSnapshot = ({ counts, people, delay }: ReadingRoomSnapshotProps) => {
  const percent = counts ? signedRate(counts) : 0;
  return (
    <section className={`${qCard} myv-rise group p-5`} style={{ animationDelay: `${delay}ms` }}>
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/10 text-teal-700 ring-1 ring-teal-600/15">
            <BookOpen size={16} />
          </span>
          Sala de lectura
        </h2>
        <Link to="/quality/reading-room" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-teal-700 transition hover:bg-teal-50">
          Abrir <ArrowUpRight size={14} className="transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </Link>
      </div>

      {!counts ? (
        <div className="mt-5 flex animate-pulse items-center gap-5">
          <span className="h-28 w-28 rounded-full bg-slate-200/70" />
          <span className="h-16 flex-1 rounded-xl bg-slate-200/60" />
        </div>
      ) : counts.total === 0 ? (
        <p className="mt-5 text-sm text-slate-500">Todavía no hay lecturas publicadas por Calidad.</p>
      ) : (
        <>
          <div className="mt-5 flex items-center gap-5">
            <svg width="0" height="0" className="absolute" aria-hidden>
              <defs>
                <linearGradient id="q-ring-gradient" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#2dd4bf" />
                  <stop offset="100%" stopColor="#0b7a75" />
                </linearGradient>
              </defs>
            </svg>
            <ProgressRing percent={percent} color="url(#q-ring-gradient)">
              <span className="text-2xl font-semibold tabular-nums text-slate-900">{percent}%</span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">firmado</span>
            </ProgressRing>
            <dl className="grid flex-1 grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-rose-500/[0.07] px-3 py-2 ring-1 ring-rose-600/10">
                <dt className="text-rose-700/80">Vencidas</dt>
                <dd className="text-lg font-semibold tabular-nums text-rose-700">{counts.expired}</dd>
              </div>
              <div className="rounded-xl bg-amber-500/[0.08] px-3 py-2 ring-1 ring-amber-600/10">
                <dt className="text-amber-700/80">Vencen pronto</dt>
                <dd className="text-lg font-semibold tabular-nums text-amber-700">{counts.due_soon}</dd>
              </div>
              <div className="rounded-xl bg-sky-500/[0.07] px-3 py-2 ring-1 ring-sky-600/10">
                <dt className="text-sky-700/80">Falta firmar</dt>
                <dd className="text-lg font-semibold tabular-nums text-sky-700">{counts.read}</dd>
              </div>
              <div className="rounded-xl bg-slate-500/[0.06] px-3 py-2 ring-1 ring-slate-500/10">
                <dt className="text-slate-500">Colaboradores</dt>
                <dd className="text-lg font-semibold tabular-nums text-slate-800">{people}</dd>
              </div>
            </dl>
          </div>
          <div className="mt-5 flex h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${counts.signed} de ${counts.total} lecturas firmadas`}>
            {STATUS_SEGMENTS.map((segment) =>
              counts[segment.key] > 0 ? (
                <span key={segment.key} className={`myv-bar h-full ${segment.bar}`} style={{ width: `${(counts[segment.key] / counts.total) * 100}%` }} title={`${segment.label}: ${counts[segment.key]}`} />
              ) : null,
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            {counts.signed.toLocaleString('es-MX')} de {counts.total.toLocaleString('es-MX')} lecturas firmadas
          </p>
        </>
      )}
    </section>
  );
};
