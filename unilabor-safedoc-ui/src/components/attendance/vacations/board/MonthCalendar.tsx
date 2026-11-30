import type { CalendarPerson, GridDay } from '../../../../types/vacations';
import { MONTH_COLORS, MONTH_NAMES, TONE_CLASSES, TONE_LEGEND, dayTooltip, toneOf, weekColumn } from '../vacationFormat';

const WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MAX_NAMES = 3;

const PERSON_CLASSES: Record<CalendarPerson['status'], string> = {
  approved: 'bg-emerald-100 text-emerald-900',
  pending: 'border border-dashed border-amber-500 bg-amber-50 text-amber-900',
  collective: 'bg-sky-100 text-sky-900',
};

/** Nombre corto para la celda: primer nombre y primer apellido. */
const shortName = (fullName: string): string => {
  const parts = fullName.trim().split(/\s+/);
  return parts.length <= 2 ? fullName : `${parts[0]} ${parts[parts.length - 2]}`;
};

interface MonthButtonGroupProps {
  months: string[];
  /** Mes elegido ('YYYY-MM') o 'all' para todos los meses del periodo. */
  value: string;
  /** Personas distintas con vacaciones (aprobadas o en analisis) en cada mes. */
  peopleByMonth: Record<string, number>;
  /** Personas distintas con vacaciones en todo el periodo. */
  periodPeople: number;
  onChange: (month: string) => void;
}

const ALL_COLOR = '#00416a';

/** Botones de colores con «Todos» (el periodo completo) y los meses del semestre. */
export const MonthButtonGroup = ({ months, value, peopleByMonth, periodPeople, onChange }: MonthButtonGroupProps) => (
  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Mes">
    <button
      type="button"
      role="radio"
      aria-checked={value === 'all'}
      onClick={() => onChange('all')}
      title={`Todos los meses del periodo · ${periodPeople} persona(s) con vacaciones`}
      className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition hover:brightness-95"
      style={
        value === 'all'
          ? { backgroundColor: ALL_COLOR, borderColor: ALL_COLOR, color: '#fff' }
          : { backgroundColor: `${ALL_COLOR}10`, borderColor: `${ALL_COLOR}40`, color: ALL_COLOR }
      }
    >
      Todos
      <span
        className="min-w-[18px] rounded-full px-1 text-[10px] leading-4"
        style={value === 'all' ? { backgroundColor: 'rgba(255,255,255,0.25)' } : { backgroundColor: `${ALL_COLOR}1f` }}
      >
        {periodPeople}
      </span>
    </button>
    {months.map((month, index) => {
      const color = MONTH_COLORS[index % MONTH_COLORS.length]!;
      const selected = month === value;
      const people = peopleByMonth[month] ?? 0;
      return (
        <button
          key={month}
          type="button"
          role="radio"
          aria-checked={selected}
          onClick={() => onChange(month)}
          title={`${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)} · ${people} persona(s) con vacaciones`}
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition hover:brightness-95"
          style={
            selected
              ? { backgroundColor: color, borderColor: color, color: '#fff' }
              : { backgroundColor: `${color}14`, borderColor: `${color}55`, color }
          }
        >
          {MONTH_NAMES[Number(month.slice(5, 7)) - 1]}
          <span
            className="min-w-[18px] rounded-full px-1 text-[10px] leading-4"
            style={selected ? { backgroundColor: 'rgba(255,255,255,0.25)' } : { backgroundColor: `${color}22` }}
          >
            {people}
          </span>
        </button>
      );
    })}
  </div>
);

interface MonthCalendarProps {
  days: GridDay[];
  people: Readonly<Record<string, CalendarPerson[]>>;
  overQuota: ReadonlySet<string>;
  focused: string | null;
  accent: string;
  onDayClick: (date: string) => void;
}

/** Un mes completo: color del REH-REG-014 por dia, festivos y bloqueos, y quien sale cada dia. */
export const MonthCalendar = ({ days, people, overQuota, focused, accent, onDayClick }: MonthCalendarProps) => {
  const offset = days[0] ? weekColumn(days[0].date) : 0;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--unilabor-neutral)]">
        {TONE_LEGEND.map(([tone, label]) => (
          <span key={tone} className="inline-flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded ${TONE_CLASSES[tone]}`} aria-hidden="true" /> {label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-emerald-100" aria-hidden="true" /> Aprobada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-dashed border-amber-500 bg-amber-50" aria-hidden="true" /> En análisis
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-rose-600" aria-hidden="true" /> Rebasa el cupo de un puesto
        </span>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase" style={{ color: accent }}>
        {WEEKDAYS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: offset }).map((_, index) => (
          <span key={`pad-${index}`} />
        ))}
        {days.map((day) => {
          const tone = toneOf(day);
          const list = people[day.date] ?? [];
          const onLeave = list.filter((person) => person.status !== 'collective').length;
          const label = dayTooltip(day);
          const sunday = weekColumn(day.date) === 0;
          return (
            <button
              key={day.date}
              type="button"
              onClick={() => onDayClick(day.date)}
              title={[label, onLeave ? `${onLeave} persona(s) de vacaciones` : ''].filter(Boolean).join(' · ') || undefined}
              className={`flex min-h-[104px] flex-col gap-0.5 rounded-lg border p-1 text-left transition hover:brightness-95 ${
                tone ? TONE_CLASSES[tone] : 'bg-white'
              }`}
              style={{ borderColor: focused === day.date ? accent : 'rgba(0,65,106,0.08)', ...(focused === day.date ? { boxShadow: `0 0 0 2px ${accent}` } : {}) }}
            >
              <span className="flex items-center justify-between">
                <span className={`text-sm font-bold ${sunday ? 'text-rose-600' : 'text-[var(--unilabor-ink)]'}`}>{Number(day.date.slice(8, 10))}</span>
                {onLeave ? (
                  <span
                    className={`min-w-[18px] rounded-full px-1 text-center text-[10px] font-bold leading-4 text-white ${overQuota.has(day.date) ? 'bg-rose-600' : ''}`}
                    style={overQuota.has(day.date) ? undefined : { backgroundColor: accent }}
                  >
                    {onLeave}
                  </span>
                ) : null}
              </span>
              {label ? <span className="truncate text-[10px] font-semibold text-[var(--unilabor-neutral)]">{label}</span> : null}
              {list.slice(0, MAX_NAMES).map((person) => (
                <span key={`${person.employee_id}-${person.status}`} className={`truncate rounded px-1 text-[10px] leading-4 ${PERSON_CLASSES[person.status]}`}>
                  {shortName(person.full_name)}
                </span>
              ))}
              {list.length > MAX_NAMES ? <span className="text-[10px] font-semibold text-[var(--unilabor-neutral)]">+{list.length - MAX_NAMES} más</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
};
