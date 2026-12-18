import type { CalendarPerson, GridDay } from '../../../../types/vacations';
import { MONTH_COLORS, MONTH_NAMES, TONE_CLASSES, TONE_LEGEND, dayTooltip, toneOf, weekColumn } from '../vacationFormat';

const WEEKDAYS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

interface SemesterOverviewProps {
  months: Array<{ month: string; days: GridDay[] }>;
  people: Readonly<Record<string, CalendarPerson[]>>;
  overQuota: ReadonlySet<string>;
  focused: string | null;
  onDayClick: (date: string) => void;
  /** Abre el mes completo (clic en su nombre). */
  onOpenMonth: (month: string) => void;
}

/**
 * Los seis meses del periodo juntos: color del REH-REG-014 por dia y cuantas
 * personas salen (en rojo si un puesto rebasa su cupo). Cada mes lleva su color.
 */
export const SemesterOverview = ({ months, people, overQuota, focused, onDayClick, onOpenMonth }: SemesterOverviewProps) => (
  <div className="space-y-2">
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--unilabor-neutral)]">
      {TONE_LEGEND.map(([tone, label]) => (
        <span key={tone} className="inline-flex items-center gap-1.5">
          <span className={`h-3 w-3 rounded ${TONE_CLASSES[tone]}`} aria-hidden="true" /> {label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-full bg-emerald-600" aria-hidden="true" /> Autorizadas
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-full bg-amber-500" aria-hidden="true" /> Pendientes de autorizar
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-3 rounded border-2 border-rose-600" aria-hidden="true" /> Rebasa el cupo de un puesto
      </span>
      <span>Clic en el nombre del mes para verlo completo.</span>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {months.map(({ month, days }, index) => {
        const color = MONTH_COLORS[index % MONTH_COLORS.length]!;
        const offset = days[0] ? weekColumn(days[0].date) : 0;
        return (
          <div key={month} className="rounded-xl border p-2" style={{ borderColor: `${color}55` }}>
            <button
              type="button"
              onClick={() => onOpenMonth(month)}
              className="mb-1 w-full rounded-md py-0.5 text-center text-xs font-bold uppercase transition hover:brightness-95"
              style={{ color, backgroundColor: `${color}14` }}
              title="Ver el mes completo"
            >
              {MONTH_NAMES[Number(month.slice(5, 7)) - 1]} {month.slice(0, 4)}
            </button>
            <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold text-[var(--unilabor-neutral)]">
              {WEEKDAYS.map((label, position) => (
                <span key={`${label}-${position}`}>{label}</span>
              ))}
            </div>
            <div className="mt-0.5 grid grid-cols-7 gap-0.5">
              {Array.from({ length: offset }).map((_, position) => (
                <span key={`pad-${position}`} />
              ))}
              {days.map((day) => {
                const tone = toneOf(day);
                const approved = (people[day.date] ?? []).filter((person) => person.status === 'approved').length;
                const pending = (people[day.date] ?? []).filter((person) => person.status === 'pending').length;
                const over = overQuota.has(day.date);
                const label = [dayTooltip(day), approved ? `${approved} autorizada(s)` : '', pending ? `${pending} pendiente(s) de autorizar` : '', over ? 'un puesto rebasa su cupo' : '']
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <button
                    key={day.date}
                    type="button"
                    title={label || undefined}
                    onClick={() => onDayClick(day.date)}
                    className={`relative flex h-8 items-center justify-center rounded-md border text-xs transition hover:brightness-95 ${tone ? TONE_CLASSES[tone] : 'bg-white'} ${
                      weekColumn(day.date) === 0 ? 'text-rose-600' : ''
                    }`}
                    style={{
                      borderColor: over ? '#e11d48' : 'rgba(15,23,42,0.08)',
                      ...(over ? { borderWidth: 2 } : {}),
                      ...(focused === day.date ? { boxShadow: `0 0 0 2px ${color}` } : {}),
                    }}
                  >
                    {Number(day.date.slice(8, 10))}
                    {approved ? (
                      <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-emerald-600 px-1 text-[9px] font-bold leading-4 text-white">{approved}</span>
                    ) : null}
                    {pending ? (
                      <span className="absolute -left-1 -top-1 min-w-[16px] rounded-full bg-amber-500 px-1 text-[9px] font-bold leading-4 text-white">{pending}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  </div>
);
