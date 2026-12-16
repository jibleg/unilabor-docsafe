import { ClockPlus, History, PenLine, ShieldCheck } from 'lucide-react';
import type { AttendanceDay, DaySegment } from '../../../api/service.api-attendance-days';
import { DAY_RESULT_COLOR, DAY_RESULT_LABEL } from '../shared/dayResult';
import { formatClock, formatDateShort, formatHours, formatTime, todayIso } from '../shared/format';
import { canJustifyDay, dayRowTone, reasonLabel } from './dayHelpers';

const AMBER = '#b97300';
const RED = '#d03b3b';
const thClass = 'whitespace-nowrap px-3 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-[var(--unilabor-neutral)]';

const ResultBadge = ({ day }: { day: AttendanceDay }) => {
  const color = DAY_RESULT_COLOR[day.day_result] ?? '#898781';
  const detail = day.day_result === 'incident' ? day.incident?.name : reasonLabel(day.reason);
  return (
    <div className="space-y-1">
      <span
        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold"
        style={{ color, borderColor: `${color}55`, backgroundColor: `${color}14` }}
      >
        <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
        {DAY_RESULT_LABEL[day.day_result] ?? day.day_result}
      </span>
      {detail && day.day_result !== 'present' ? <p className="text-[11px] text-[var(--unilabor-neutral)]">{detail}</p> : null}
      {day.is_late_accumulation_absence ? <p className="text-[11px] font-bold" style={{ color: RED }}>Falta por retardos acumulados</p> : null}
      {day.has_pending_review ? <p className="text-[11px] font-bold" style={{ color: AMBER }}>Checada en revisión</p> : null}
    </div>
  );
};

/** Lineas por bloque (jornada partida) o una sola linea con los datos del dia. */
const toLines = (day: AttendanceDay): DaySegment[] =>
  day.segments.length > 0
    ? day.segments
    : [{
        shift_id: null, name: null, expected_start: day.expected_start_time, expected_end: day.expected_end_time,
        clock_in_at: day.clock_in_at, clock_out_at: day.clock_out_at, clock_in_punch_id: null, clock_out_punch_id: null,
        late_minutes: day.late_minutes, early_departure_minutes: day.early_departure_minutes, hours: Number(day.worked_hours ?? 0), has_punches: false,
      }];

interface DaysTableProps {
  days: AttendanceDay[];
  canAuthorize: boolean;
  onJustify: (day: AttendanceDay) => void;
  onManualPunch: (day: AttendanceDay) => void;
  onAuthorizeOvertime: (day: AttendanceDay) => void;
  onHistory: (day: AttendanceDay) => void;
}

const actionClass =
  'rounded-lg p-1.5 text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_40%,transparent)]';

export const DaysTable = ({ days, canAuthorize, onJustify, onManualPunch, onAuthorizeOvertime, onHistory }: DaysTableProps) => {
  const today = todayIso();
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead className="border-b border-[rgba(15,23,42,0.08)] bg-[rgba(241,245,249,0.96)]">
          <tr>
            <th className={thClass}>Día</th>
            <th className={thClass}>Colaborador</th>
            <th className={thClass}>Horario</th>
            <th className={thClass}>Entrada</th>
            <th className={thClass}>Salida</th>
            <th className={thClass}>Resultado</th>
            <th className={`${thClass} text-right`}>Ordinarias</th>
            <th className={`${thClass} text-right`}>Extra</th>
            <th className={`${thClass} text-center`}>Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[rgba(15,23,42,0.06)]">
          {days.map((day) => {
            const tone = dayRowTone(day);
            const lines = toLines(day);
            const rowBg = tone === 'absent' ? 'bg-[rgba(208,59,59,0.06)]' : tone === 'review' ? 'bg-[rgba(217,139,0,0.08)]' : '';
            return (
              <tr key={day.id} className={`align-top ${rowBg}`}>
                <td className="whitespace-nowrap px-3 py-3 font-semibold capitalize text-[var(--color-brand-700)]">{formatDateShort(day.work_date)}</td>
                <td className="px-3 py-3">
                  <p className="whitespace-nowrap font-semibold text-[var(--unilabor-ink)]">{day.employee.full_name}</p>
                  <p className="text-xs text-[var(--unilabor-neutral)]">
                    {[day.employee.code, day.employee.branch_name].filter(Boolean).join(' · ') || 'Sin sucursal'}
                  </p>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-[var(--unilabor-ink)]">
                  {lines.some((l) => l.expected_start) ? (
                    lines.map((l, i) => (
                      <p key={i}>{l.expected_start ? `${formatClock(l.expected_start)} – ${formatClock(l.expected_end)}` : '—'}</p>
                    ))
                  ) : '—'}
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  {lines.map((l, i) => (
                    <p key={i} className="text-[var(--unilabor-ink)]">
                      {formatTime(l.clock_in_at)}
                      {l.late_minutes > 0 ? <span className="ml-1.5 text-xs font-bold" style={{ color: AMBER }}>+{l.late_minutes} min</span> : null}
                    </p>
                  ))}
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  {lines.map((l, i) => (
                    <p key={i} className="text-[var(--unilabor-ink)]">
                      {formatTime(l.clock_out_at)}
                      {l.early_departure_minutes > 0 ? <span className="ml-1.5 text-xs font-bold" style={{ color: AMBER }}>−{l.early_departure_minutes} min</span> : null}
                    </p>
                  ))}
                </td>
                <td className="px-3 py-3"><ResultBadge day={day} /></td>
                <td className="whitespace-nowrap px-3 py-3 text-right text-[var(--unilabor-ink)]">{Number(day.ordinary_hours) > 0 ? formatHours(day.ordinary_hours) : '—'}</td>
                <td className="whitespace-nowrap px-3 py-3 text-right font-semibold text-[var(--color-brand-700)]">
                  {Number(day.overtime_hours) > 0 ? formatHours(day.overtime_hours) : '—'}
                  {day.unauthorized_notice ? (
                    <p className="text-[11px] font-bold" style={{ color: AMBER }} title="Excedente sin autorizar">+{formatHours(day.unauthorized_hours)} sin autorizar</p>
                  ) : null}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-center">
                  <div className="inline-flex items-center gap-1">
                    {canAuthorize && day.unauthorized_notice ? (
                      <button type="button" title="Autorizar extra" aria-label={`Autorizar extra ${day.employee.full_name} ${day.work_date}`} onClick={() => onAuthorizeOvertime(day)} className={actionClass}>
                        <ClockPlus size={17} />
                      </button>
                    ) : null}
                    {canAuthorize && canJustifyDay(day) ? (
                      <button type="button" title="Justificar" aria-label={`Justificar ${day.employee.full_name} ${day.work_date}`} onClick={() => onJustify(day)} className={actionClass}>
                        <ShieldCheck size={17} />
                      </button>
                    ) : null}
                    {canAuthorize && day.work_date <= today ? (
                      <button type="button" title="Checada manual" aria-label={`Checada manual ${day.employee.full_name} ${day.work_date}`} onClick={() => onManualPunch(day)} className={actionClass}>
                        <PenLine size={17} />
                      </button>
                    ) : null}
                    <button type="button" title={day.versions > 1 ? `Historial: ${day.versions} versiones` : 'Historial'} aria-label={`Historial ${day.employee.full_name} ${day.work_date}`} onClick={() => onHistory(day)} className={`${actionClass} relative`}>
                      <History size={17} />
                      {day.versions > 1 ? <span aria-hidden className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-[#b97300]" /> : null}
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
