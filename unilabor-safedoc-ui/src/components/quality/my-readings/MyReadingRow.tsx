import { AlarmClock, AlertTriangle, BookOpen, Circle, Clock, PenLine } from 'lucide-react';
import type { MyReading } from '../../../types/models';
import { formatStamp } from '../../../pages/QualityReadingRoomPage.helpers';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { rise } from '../ui/qualityStyles';
import { deadlineInfo, groupOf, pagesPercent, type DeadlineTone } from './myReadings.helpers';

interface MyReadingRowProps {
  reading: MyReading;
  now: number;
  onRead: (reading: MyReading) => void;
  onSign: (reading: MyReading) => void;
  /** Posición en la lista, para la entrada escalonada. */
  index?: number;
}

const DEADLINE_TEXT: Record<DeadlineTone, string> = {
  overdue: 'text-rose-700',
  urgent: 'text-amber-700',
  soon: 'text-amber-600',
  calm: 'text-slate-500',
  none: 'text-slate-500',
};

const ICON_BOX = 'flex h-9 w-9 items-center justify-center rounded-xl ring-1 transition duration-300 group-hover:scale-110';

/** Fila compacta de una lectura pendiente: estado, avance, plazo y acción. */
export const MyReadingRow = ({ reading, now, onRead, onSign, index = 0 }: MyReadingRowProps) => {
  const group = groupOf(reading);
  const deadline = deadlineInfo(reading, now);
  const percent = pagesPercent(reading);
  const started = reading.pages_seen_count > 0;

  const icon =
    group === 'expired' ? (
      <span className={`${ICON_BOX} bg-rose-50 text-rose-600 ring-rose-600/10`}>
        <AlertTriangle size={17} />
      </span>
    ) : group === 'sign' ? (
      <span className={`${ICON_BOX} bg-sky-50 text-sky-600 ring-sky-600/10`}>
        <PenLine size={17} />
      </span>
    ) : started ? (
      <span className={`${ICON_BOX} bg-teal-50 text-teal-600 ring-teal-600/10`}>
        <BookOpen size={17} />
      </span>
    ) : (
      <span className={`${ICON_BOX} bg-amber-50 text-amber-600 ring-amber-600/10`}>
        <Circle size={17} />
      </span>
    );

  return (
    <li
      className="myv-rise group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-teal-50/40 md:grid-cols-[auto_minmax(0,1fr)_180px_130px_150px]"
      style={rise(Math.min(index, 12), 40, 40)}
    >
      {icon}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold tracking-tight text-slate-800" title={reading.document_title}>
          {reading.document_title}
        </p>
        <p className="truncate text-[11px] text-slate-500">
          {group === 'sign' ? 'Leído completo · falta tu firma' : group === 'expired' ? 'Plazo vencido' : started ? 'En curso' : 'Sin iniciar'}
          {reading.instructions ? ` · ${reading.instructions}` : ''}
        </p>
      </div>

      <div className="col-span-3 flex items-center gap-2 md:col-span-1">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div
            className={`myv-bar h-full rounded-full ${group === 'expired' ? 'bg-rose-400' : group === 'sign' ? 'bg-sky-500' : 'bg-gradient-to-r from-teal-500 to-teal-700'}`}
            style={{ width: `${percent}%` }}
          />
        </div>
        <span className="w-16 text-right text-[11px] font-semibold tabular-nums text-slate-700">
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
            className="q-sheen inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-sky-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-sky-500/20 transition hover:-translate-y-px hover:brightness-110 active:scale-[0.98]"
          >
            <PenLine size={13} /> Firmar
          </button>
        ) : group === 'expired' ? (
          <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-rose-600/15" title="El plazo venció: pide a Calidad que te lo amplíe">
            Pide ampliación
          </span>
        ) : (
          <QualityPrimaryButton onClick={() => onRead(reading)} className="!px-3.5 !py-1.5 !text-xs">
            <BookOpen size={13} /> {started ? 'Continuar' : 'Leer'}
          </QualityPrimaryButton>
        )}
      </div>
    </li>
  );
};
