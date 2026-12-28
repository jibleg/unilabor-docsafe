import type { GridDay } from '../../../types/vacations';
import { MONTH_NAMES, TONE_CLASSES, TONE_LEGEND, dayTooltip, fullDayMessage, groupByMonth, requestedDayMessage, toneOf, weekColumn } from './vacationFormat';

interface SemesterCalendarProps {
  days: GridDay[];
  /** Dias elegidos para agregar (seleccion del usuario). */
  addSelected?: ReadonlySet<string>;
  /** Dias elegidos para quitar. */
  removeSelected?: ReadonlySet<string>;
  approved?: ReadonlySet<string>;
  collective?: ReadonlySet<string>;
  pending?: ReadonlySet<string>;
  /** Limite de colaboradores por dia: llenos con dias autorizados y llenos contando solicitudes por resolver. */
  limit?: { max: number; full: ReadonlySet<string>; requested: ReadonlySet<string> };
  onDayClick?: (date: string, day: GridDay) => void;
  /** Bloquea los dias pasados o de hoy. */
  minDate?: string;
  /** Meses por renglon en pantallas anchas: 3 (pagina) o 2 (drawers y paneles angostos). */
  columns?: 2 | 3;
}

const WEEKDAYS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

/** Los seis meses del semestre con los colores del REH-REG-014 y las capas de vacaciones del colaborador. */
export const SemesterCalendar = ({
  days,
  addSelected,
  removeSelected,
  approved,
  collective,
  pending,
  limit,
  onDayClick,
  minDate,
  columns = 3,
}: SemesterCalendarProps) => {
  const months = groupByMonth(days);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--unilabor-neutral)]">
        {TONE_LEGEND.map(([tone, label]) => (
          <span key={tone} className="inline-flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded ${TONE_CLASSES[tone]}`} aria-hidden="true" /> {label}
          </span>
        ))}
        {limit?.full.size ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-orange-300" aria-hidden="true" /> Límite por día alcanzado
          </span>
        ) : null}
        {limit?.requested.size ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-orange-100 ring-1 ring-orange-300" aria-hidden="true" /> Con muchas solicitudes (se puede pedir)
          </span>
        ) : null}
        {approved ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-emerald-500" aria-hidden="true" /> Vacaciones aprobadas
          </span>
        ) : null}
        {collective ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-sky-500" aria-hidden="true" /> Día colectivo registrado (no se quita)
          </span>
        ) : null}
        {pending ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border-2 border-dashed border-amber-500" aria-hidden="true" /> En análisis
          </span>
        ) : null}
        {addSelected ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-[var(--color-brand-700)]" aria-hidden="true" /> Elegido
          </span>
        ) : null}
        {removeSelected ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-rose-500" aria-hidden="true" /> Se quita
          </span>
        ) : null}
      </div>
      <div className={`grid gap-3 sm:grid-cols-2 ${columns === 3 ? 'xl:grid-cols-3' : ''}`}>
        {months.map(({ month, days: monthDays }) => {
          const offset = weekColumn(monthDays[0]!.date);
          return (
            <div key={month} className="rounded-xl border border-[rgba(15,23,42,0.1)] p-2">
              <p className="mb-1 text-center text-xs font-bold uppercase text-[var(--color-brand-700)]">
                {MONTH_NAMES[Number(month.slice(5, 7)) - 1]} {month.slice(0, 4)}
              </p>
              <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold text-[var(--unilabor-neutral)]">
                {WEEKDAYS.map((label, index) => (
                  <span key={`${label}-${index}`}>{label}</span>
                ))}
              </div>
              <div className="mt-0.5 grid grid-cols-7 gap-0.5">
                {Array.from({ length: offset }).map((_, index) => (
                  <span key={`pad-${index}`} />
                ))}
                {monthDays.map((day) => {
                  const tone = toneOf(day);
                  const isAdd = addSelected?.has(day.date);
                  const isRemove = removeSelected?.has(day.date);
                  const isCollective = collective?.has(day.date);
                  const isApproved = !isCollective && approved?.has(day.date);
                  const isPending = pending?.has(day.date);
                  const isFull = !day.holiday && limit?.full.has(day.date);
                  const isRequested = !day.holiday && limit?.requested.has(day.date);
                  const past = minDate ? day.date <= minDate : false;
                  const base = isRemove
                    ? 'bg-rose-500 text-white line-through'
                    : isAdd
                      ? 'bg-[var(--color-brand-700)] text-white'
                      : isCollective
                        ? 'bg-sky-500 text-white'
                        : isApproved
                          ? 'bg-emerald-500 text-white'
                          : isFull
                            ? 'bg-orange-300'
                          : tone
                            ? TONE_CLASSES[tone]
                            : isRequested
                              ? 'bg-orange-100'
                              : 'bg-white';
                  const tooltip = [dayTooltip(day), isFull && limit ? fullDayMessage(limit.max) : '', isRequested && limit ? requestedDayMessage(limit.max) : '', isCollective ? 'Día colectivo: no se puede quitar' : '', isApproved ? 'Vacaciones' : '', isPending ? 'En análisis' : '']
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <button
                      key={day.date}
                      type="button"
                      title={tooltip || undefined}
                      disabled={!onDayClick || past}
                      onClick={() => onDayClick?.(day.date, day)}
                      className={`relative flex h-8 items-center justify-center rounded-md border text-xs transition ${base} ${
                        isPending ? 'border-2 border-dashed border-amber-500' : 'border-[rgba(15,23,42,0.08)]'
                      } ${
                        weekColumn(day.date) === 0 && !isAdd && !isApproved && !isCollective ? 'text-rose-600' : ''
                      } ${onDayClick && !past ? 'hover:brightness-95' : 'cursor-default'} ${past ? 'opacity-50' : ''}`}
                    >
                      {Number(day.date.slice(8, 10))}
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
};
