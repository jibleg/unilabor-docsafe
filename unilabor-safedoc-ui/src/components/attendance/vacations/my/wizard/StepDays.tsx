import { CheckCircle2, Eraser, Loader2, MousePointerClick } from 'lucide-react';
import type { Allotment, GridDay, MyCalendar } from '../../../../../types/vacations';
import { SemesterCalendar } from '../../SemesterCalendar';
import { fmtDays } from '../useCountUp';
import { DayChips } from './DayChips';
import { quotaFullMessage, type DailyLimitDays, type MyKind, type QuotaUse } from './wizardLogic';

interface StepDaysProps {
  calendar: MyCalendar | null;
  allotment: Allotment | null;
  today: string;
  kind: MyKind;
  addDays: Set<string>;
  removeDays: Set<string>;
  addList: string[];
  removeList: string[];
  approved: ReadonlySet<string>;
  collective: ReadonlySet<string>;
  pending: ReadonlySet<string>;
  dailyLimit: DailyLimitDays;
  quota: QuotaUse;
  /** Días que descontaría la selección según la revisión en línea (null mientras revisa). */
  netDays: number | null;
  onDayClick: (date: string, day: GridDay) => void;
  onUnselect: (date: string) => void;
  onClear: () => void;
}

const Counter = ({ label, value, color }: { label: string; value: string; color: string }) => (
  <div className="rounded-2xl px-3 py-2 text-white" style={{ background: color }}>
    <p className="text-[10px] font-bold uppercase tracking-wide text-white/85">{label}</p>
    <p className="text-2xl font-black tabular-nums leading-tight">{value}</p>
  </div>
);

/** Paso 2: calendario del semestre con contadores en vivo y los chips de la selección. */
export const StepDays = ({
  calendar,
  allotment,
  today,
  kind,
  addDays,
  removeDays,
  addList,
  removeList,
  approved,
  collective,
  pending,
  dailyLimit,
  quota,
  netDays,
  onDayClick,
  onUnselect,
  onClear,
}: StepDaysProps) => {
  const chosen = addList.length + removeList.length;
  // Mismo criterio que bloquea el siguiente toque en el calendario.
  const full = kind === 'request' && quota.free !== null && quota.used + 1 > quota.free;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Counter label="Elegidos" value={String(chosen)} color="#0ea5e9" />
        <Counter label="Descuenta" value={netDays === null ? '…' : fmtDays(netDays)} color="#ec4899" />
        <Counter label="Libres" value={allotment?.eligible ? fmtDays(allotment.available_days) : '—'} color="#8b5cf6" />
      </div>

      {full && quota.free !== null ? (
        <p className="flex items-center gap-2 rounded-2xl bg-violet-50 px-4 py-3 text-xs font-medium text-violet-900" role="status">
          <CheckCircle2 size={18} className="shrink-0 text-violet-500" aria-hidden="true" />
          {quotaFullMessage(quota.free, kind)}
        </p>
      ) : null}

      {chosen === 0 && full ? null : chosen === 0 ? (
        <p className="flex items-center gap-2 rounded-2xl bg-sky-50 px-4 py-3 text-xs font-medium text-sky-800">
          <MousePointerClick size={18} className="shrink-0 text-sky-500" aria-hidden="true" />
          {kind === 'request' ? 'Toca los días libres del calendario.' : 'Toca un día aprobado (verde) para quitarlo y un día libre para agregarlo.'}
        </p>
      ) : (
        <div className="flex items-start justify-between gap-2">
          <DayChips addList={addList} removeList={removeList} onUnselect={onUnselect} />
          <button
            type="button"
            onClick={onClear}
            title="Quitar todos"
            aria-label="Quitar todos"
            className="shrink-0 rounded-full bg-slate-100 p-2 text-slate-500 transition hover:bg-rose-100 hover:text-rose-600"
          >
            <Eraser size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {calendar ? (
        <SemesterCalendar
          days={calendar.days}
          approved={approved}
          collective={collective}
          pending={pending}
          limit={dailyLimit}
          addSelected={addDays}
          removeSelected={removeDays}
          onDayClick={onDayClick}
          minDate={today}
        />
      ) : (
        <p className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Cargando calendario…
        </p>
      )}
    </div>
  );
};
