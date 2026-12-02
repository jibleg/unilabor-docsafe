import { AlarmClock, AlertTriangle, BookOpen, CheckCircle2, Clock, Download, FileText, GraduationCap, PenLine } from 'lucide-react';
import type { MyReading } from '../../../types/models';
import { formatStamp } from '../../../pages/QualityReadingRoomPage.helpers';
import { deadlineInfo, groupOf, pagesPercent, type DeadlineTone, type MyReadingGroup } from './myReadings.helpers';

interface MyReadingCardProps {
  reading: MyReading;
  now: number;
  onRead: (reading: MyReading) => void;
  onSign: (reading: MyReading) => void;
  onOpenSignedCopy: (reading: MyReading) => void;
}

const GROUP_STYLE: Record<MyReadingGroup, { label: string; pill: string; accent: string; bar: string; icon: string }> = {
  todo: {
    label: 'Por leer',
    pill: 'bg-amber-50 text-amber-700 ring-amber-200',
    accent: 'from-amber-300 to-amber-500',
    bar: 'bg-gradient-to-r from-[#0ea5a4] to-[#0b7a75]',
    icon: 'bg-amber-50 text-amber-600',
  },
  sign: {
    label: 'Por firmar',
    pill: 'bg-sky-50 text-sky-700 ring-sky-200',
    accent: 'from-sky-400 to-sky-600',
    bar: 'bg-gradient-to-r from-sky-400 to-sky-600',
    icon: 'bg-sky-50 text-sky-600',
  },
  expired: {
    label: 'Vencida',
    pill: 'bg-rose-50 text-rose-700 ring-rose-200',
    accent: 'from-rose-400 to-rose-600',
    bar: 'bg-gradient-to-r from-rose-400 to-rose-600',
    icon: 'bg-rose-50 text-rose-600',
  },
  signed: {
    label: 'Firmada',
    pill: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    accent: 'from-emerald-400 to-emerald-600',
    bar: 'bg-gradient-to-r from-emerald-400 to-emerald-600',
    icon: 'bg-emerald-50 text-emerald-600',
  },
};

const DEADLINE_STYLE: Record<DeadlineTone, string> = {
  overdue: 'text-rose-700 bg-rose-50',
  urgent: 'text-amber-800 bg-amber-50',
  soon: 'text-amber-700 bg-amber-50/60',
  calm: 'text-[var(--unilabor-neutral)] bg-[rgba(0,65,106,0.04)]',
  none: 'text-emerald-700 bg-emerald-50',
};

const formatDuration = (seconds: number): string => {
  if (seconds <= 0) return '—';
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

/** Tarjeta de una lectura: estado, avance de páginas, plazo y la acción que toca. */
export const MyReadingCard = ({ reading, now, onRead, onSign, onOpenSignedCopy }: MyReadingCardProps) => {
  const group = groupOf(reading);
  if (!group) return null;
  const style = GROUP_STYLE[group];
  const deadline = deadlineInfo(reading, now);
  const percent = pagesPercent(reading);
  const started = reading.pages_seen_count > 0;

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-[rgba(0,65,106,0.08)] bg-white shadow-[0_1px_2px_rgba(11,34,53,0.04),0_8px_24px_-16px_rgba(11,34,53,0.18)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_2px_4px_rgba(11,34,53,0.05),0_16px_32px_-16px_rgba(11,34,53,0.28)]">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${style.accent}`} />

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start gap-3">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${style.icon}`}>
            {group === 'signed' ? <CheckCircle2 size={20} /> : group === 'expired' ? <AlertTriangle size={20} /> : <FileText size={20} />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${style.pill}`}>{style.label}</span>
              {reading.status === 'in_progress' ? (
                <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700 ring-1 ring-teal-200">En curso</span>
              ) : null}
              {reading.induction_phase_concluded && group !== 'signed' ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200"
                  title="Ya aprobaste esta fase de Inducción; falta tu firma de lectura como evidencia para la acreditación"
                >
                  <GraduationCap size={12} /> Fase concluida
                </span>
              ) : null}
            </div>
            <h3 className="mt-1.5 line-clamp-2 text-[15px] font-semibold leading-snug text-[var(--color-brand-700)]" title={reading.document_title}>
              {reading.document_title}
            </h3>
          </div>
        </div>

        {reading.instructions && group !== 'signed' ? (
          <p className="mt-3 line-clamp-2 rounded-lg bg-[rgba(0,65,106,0.03)] px-3 py-2 text-xs leading-relaxed text-[var(--unilabor-neutral)]" title={reading.instructions}>
            {reading.instructions}
          </p>
        ) : null}

        <div className="mt-4">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium text-[var(--unilabor-neutral)]">
              {group === 'signed' ? 'Leído completo' : started ? 'Avance de lectura' : 'Sin iniciar'}
            </span>
            <span className="font-semibold tabular-nums text-[var(--color-brand-700)]">
              {reading.pages_seen_count}/{reading.pages_total} pág. · {percent}%
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[rgba(0,65,106,0.07)]">
            <div className={`h-full rounded-full transition-all duration-500 ${style.bar}`} style={{ width: `${percent}%` }} />
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
          <div className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold ${DEADLINE_STYLE[deadline.tone]}`}>
            {deadline.tone === 'urgent' || deadline.tone === 'overdue' ? <AlarmClock size={13} /> : group === 'signed' ? <CheckCircle2 size={13} /> : <Clock size={13} />}
            <dt className="sr-only">Plazo</dt>
            <dd className="truncate" title={reading.deadline_at ? formatStamp(reading.deadline_at) : undefined}>
              {group === 'signed' && reading.signed_at ? `Firmó ${formatStamp(reading.signed_at).slice(0, 10)}` : deadline.label}
            </dd>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-[rgba(0,65,106,0.04)] px-2.5 py-1.5 text-[var(--unilabor-neutral)]">
            <BookOpen size={13} />
            <dt className="sr-only">Tiempo de lectura</dt>
            <dd className="truncate">{formatDuration(reading.active_seconds)}</dd>
          </div>
        </dl>
      </div>

      <div className="border-t border-[rgba(0,65,106,0.06)] bg-[rgba(239,245,250,0.45)] px-5 py-3">
        {group === 'signed' ? (
          reading.has_signed_copy ? (
            <button
              type="button"
              onClick={() => onOpenSignedCopy(reading)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50"
            >
              <Download size={15} /> Ver constancia
            </button>
          ) : (
            <p className="text-center text-xs text-[var(--unilabor-neutral)]">Constancia en proceso</p>
          )
        ) : group === 'sign' ? (
          <button
            type="button"
            onClick={() => onSign(reading)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-sky-700 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-sky-500/20 transition hover:opacity-95"
          >
            <PenLine size={15} /> Firmar
          </button>
        ) : group === 'expired' ? (
          <p className="flex items-center justify-center gap-1.5 py-1.5 text-center text-xs font-medium text-rose-700">
            <AlarmClock size={14} /> Plazo vencido: pide a Calidad que te lo amplíe
          </p>
        ) : (
          <button
            type="button"
            onClick={() => onRead(reading)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:opacity-95"
            style={{ background: 'linear-gradient(135deg, #0ea5a4, #0b7a75)', boxShadow: '0 8px 18px -10px rgba(14,165,164,0.6)' }}
          >
            <BookOpen size={15} /> {started ? 'Continuar lectura' : 'Leer documento'}
          </button>
        )}
      </div>
    </article>
  );
};
