import { AlarmClock, AlertTriangle, BookOpen, Circle, Clock, PenLine } from 'lucide-react';
import type { MyReading } from '../../../types/models';
import { formatStamp } from '../../../pages/QualityReadingRoomPage.helpers';
import { deadlineInfo, groupOf, pagesPercent, type DeadlineTone } from './myReadings.helpers';

interface MyReadingRowProps {
  reading: MyReading;
  now: number;
  onRead: (reading: MyReading) => void;
  onSign: (reading: MyReading) => void;
}

const DEADLINE_TEXT: Record<DeadlineTone, string> = {
  overdue: 'text-rose-700',
  urgent: 'text-amber-700',
  soon: 'text-amber-600',
  calm: 'text-[var(--unilabor-neutral)]',
  none: 'text-[var(--unilabor-neutral)]',
};

/** Fila compacta de una lectura pendiente: estado, avance, plazo y acción. */
export const MyReadingRow = ({ reading, now, onRead, onSign }: MyReadingRowProps) => {
  const group = groupOf(reading);
  const deadline = deadlineInfo(reading, now);
  const percent = pagesPercent(reading);
  const started = reading.pages_seen_count > 0;

  const icon =
    group === 'expired' ? (
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
        <AlertTriangle size={17} />
      </span>
    ) : group === 'sign' ? (
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
        <PenLine size={17} />
      </span>
    ) : started ? (
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
        <BookOpen size={17} />
      </span>
    ) : (
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
        <Circle size={17} />
      </span>
    );

  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 transition hover:bg-[rgba(14,165,164,0.04)] md:grid-cols-[auto_minmax(0,1fr)_180px_130px_150px]">
      {icon}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-[var(--color-brand-700)]" title={reading.document_title}>
          {reading.document_title}
        </p>
        <p className="truncate text-[11px] text-[var(--unilabor-neutral)]">
          {group === 'sign' ? 'Leído completo · falta tu firma' : group === 'expired' ? 'Plazo vencido' : started ? 'En curso' : 'Sin iniciar'}
          {reading.instructions ? ` · ${reading.instructions}` : ''}
        </p>
      </div>

      <div className="col-span-3 flex items-center gap-2 md:col-span-1">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[rgba(0,65,106,0.07)]">
          <div
            className={`h-full rounded-full ${group === 'expired' ? 'bg-rose-400' : group === 'sign' ? 'bg-sky-500' : 'bg-gradient-to-r from-[#0ea5a4] to-[#0b7a75]'}`}
            style={{ width: `${percent}%` }}
          />
        </div>
        <span className="w-16 text-right text-[11px] font-semibold tabular-nums text-[var(--color-brand-700)]">
          {reading.pages_seen_count}/{reading.pages_total} pág.
        </span>
      </div>

      <p
        className={`hidden items-center gap-1.5 text-xs font-medium md:flex ${DEADLINE_TEXT[deadline.tone]}`}
        title={reading.deadline_at ? formatStamp(reading.deadline_at) : undefined}
      >
        {deadline.tone === 'urgent' || deadline.tone === 'overdue' ? <AlarmClock size={13} /> : <Clock size={13} />}
        {deadline.label}
      </p>

      <div className="col-start-3 row-start-1 flex justify-end md:col-start-auto md:row-start-auto">
        {group === 'sign' ? (
          <button
            type="button"
            onClick={() => onSign(reading)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-sky-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-95"
          >
            <PenLine size={13} /> Firmar
          </button>
        ) : group === 'expired' ? (
          <span className="text-[11px] font-medium text-rose-700" title="El plazo venció: pide a Calidad que te lo amplíe">
            Pide ampliación
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onRead(reading)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-95"
            style={{ background: 'linear-gradient(135deg, #0ea5a4, #0b7a75)' }}
          >
            <BookOpen size={13} /> {started ? 'Continuar' : 'Leer'}
          </button>
        )}
      </div>
    </li>
  );
};
