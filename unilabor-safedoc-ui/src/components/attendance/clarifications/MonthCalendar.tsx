import type { MyMonth } from '../../../api/service.api-my-attendance';
import { DAY_RESULT_COLOR, DAY_RESULT_LABEL } from '../shared/dayResult';
import { formatDate, formatTime } from '../shared/format';
import { monthWeeks } from './clarificationHelpers';

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

/** Mes completo: cada día con su resultado y sus horas de entrada y salida. */
export const MonthCalendar = ({ data, onSelect }: { data: MyMonth; onSelect: (date: string) => void }) => {
  const byDate = new Map(data.days.map((day) => [day.work_date, day]));
  const pending = new Set(data.clarifications.filter((item) => item.status === 'pending').map((item) => item.work_date));
  return (
    <div>
      <div className="mb-1 grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-500" aria-hidden="true">
        {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {monthWeeks(data.month).flat().map((date, index) => {
          if (!date) return <span key={`empty-${index}`} />;
          const day = byDate.get(date);
          const color = day ? DAY_RESULT_COLOR[day.day_result] : '#cbd5e1';
          const label = day ? day.incident_name ?? DAY_RESULT_LABEL[day.day_result] : '';
          return (
            <button
              key={date}
              type="button"
              disabled={date > data.today}
              aria-label={`${formatDate(date)}${label ? `, ${label}` : ''}${pending.has(date) ? ', en revisión' : ''}`}
              onClick={() => onSelect(date)}
              className={`relative flex min-h-16 flex-col items-start overflow-hidden rounded-xl border bg-white p-1.5 text-left transition hover:shadow-md disabled:cursor-default disabled:opacity-40 disabled:shadow-none sm:min-h-20 sm:p-2 ${date === data.today ? 'border-[var(--color-brand-700)]' : 'border-[rgba(15,23,42,0.1)]'}`}
              style={{ borderLeft: `4px solid ${color}` }}
            >
              <span className="text-xs font-bold text-[var(--unilabor-ink)]">{Number(date.slice(8))}</span>
              {label ? <span className="hidden w-full truncate text-xs font-semibold sm:block" style={{ color }}>{label}</span> : null}
              {day?.clock_in_at ? <span className="hidden text-xs tabular-nums text-slate-500 md:block">{formatTime(day.clock_in_at)} – {formatTime(day.clock_out_at)}</span> : null}
              {pending.has(date) ? <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-amber-500" title="Aclaración en revisión" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
};
