import { useEffect, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import type { LiveBoard, LivePerson } from '../../../api/service.api-attendance-boards';
import { openAttendanceFile } from '../../../api/service.api-attendance-common';
import { listAttendancePunches, type AttendancePunch } from '../../../api/service.api-attendance-days';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifyError } from '../../../utils/notify';
import { REVIEW_LABEL, methodLabel, punchTypeLabel } from '../punches/punchHelpers';
import { ModalShell } from '../schedule/ModalShell';
import { formatDate, formatTime } from '../shared/format';
import { BAD_COLOR, GOOD_COLOR, LIVE_STATUS_META, WARN_COLOR } from './boardHelpers';
import { EmptyNote, ErrorBlock, StatusDot } from './BoardParts';

const REVIEW_COLOR = { pending: WARN_COLOR, approved: GOOD_COLOR, rejected: BAD_COLOR } as const;

const isoDay = (value: string): string => {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const originLabel = (punch: AttendancePunch): string => {
  if (punch.source === 'manual') return 'Manual';
  if (punch.source === 'contingency') return 'Contingencia';
  return [punch.terminal?.name, punch.branch?.name].filter(Boolean).join(' · ') || 'Reloj';
};

/** Checadas del dia en orden cronologico; en turno nocturno incluye hasta la salida del dia siguiente. */
const fetchDayPunches = async (employeeId: number, date: string, clockOutAt: string | null): Promise<AttendancePunch[]> => {
  const outDay = clockOutAt ? isoDay(clockOutAt) : date;
  const { data } = await listAttendancePunches({
    from: date, to: outDay > date ? outDay : date, employee_id: String(employeeId), limit: 200,
  });
  return data
    .filter((p) => isoDay(p.punched_at) === date || (clockOutAt !== null && Date.parse(p.punched_at) <= Date.parse(clockOutAt)))
    .sort((a, b) => Date.parse(a.punched_at) - Date.parse(b.punched_at));
};

const PunchRow = ({ punch, date }: { punch: AttendancePunch; date: string }) => (
  <li className="flex items-center gap-3 py-2.5">
    <span className={`w-12 shrink-0 font-mono text-base font-bold text-[var(--color-brand-700)] ${punch.review_status === 'rejected' ? 'line-through opacity-60' : ''}`}>
      {formatTime(punch.punched_at)}
    </span>
    <div className="min-w-0 flex-1 text-sm">
      <p className="font-semibold text-[var(--unilabor-ink)]">
        {punchTypeLabel(punch.punch_type)}
        {isoDay(punch.punched_at) !== date ? <span className="font-normal text-[var(--unilabor-neutral)]"> · {formatDate(isoDay(punch.punched_at))}</span> : null}
      </p>
      <p className="text-xs text-[var(--unilabor-neutral)]">{[...new Set([originLabel(punch), methodLabel(punch.verification_method)])].join(' · ')}</p>
      {punch.manual_justification ? <p className="text-xs text-[var(--unilabor-neutral)]">{punch.manual_justification}</p> : null}
      {punch.review_status !== 'none' && punch.review_reason ? <p className="text-xs text-[var(--unilabor-neutral)]">{punch.review_reason}</p> : null}
    </div>
    {punch.review_status !== 'none' ? (
      <span className="shrink-0 text-xs font-bold" style={{ color: REVIEW_COLOR[punch.review_status] }}>{REVIEW_LABEL[punch.review_status]}</span>
    ) : null}
    {punch.has_photo ? (
      <button type="button" aria-label={`Ver foto de las ${formatTime(punch.punched_at)}`}
        className="shrink-0 rounded-lg border border-[rgba(15,23,42,0.12)] p-1.5 text-[var(--color-brand-700)] hover:bg-slate-100"
        onClick={() => { openAttendanceFile(`/attendance/punches/${punch.id}/photo`).catch(() => notifyError('No se pudo abrir la foto.')); }}>
        <Camera size={15} />
      </button>
    ) : null}
  </li>
);

/** Se monta por colaborador (key): al cambiar de persona nunca quedan checadas de la anterior. */
const DayPunchList = ({ person, board }: { person: LivePerson; board: LiveBoard }) => {
  const [punches, setPunches] = useState<AttendancePunch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { employee_id: employeeId, clock_out_at: clockOutAt } = person;

  // Depende de `board` para releer las checadas con cada actualizacion del tablero.
  useEffect(() => {
    let active = true;
    fetchDayPunches(employeeId, board.date, clockOutAt)
      .then((list) => { if (active) { setPunches(list); setError(null); } })
      .catch((err) => { if (active) setError(getApiErrorMessage(err, 'No se pudieron cargar las checadas.')); });
    return () => { active = false; };
  }, [employeeId, clockOutAt, board, attempt]);

  if (punches) {
    return punches.length === 0
      ? <EmptyNote>Sin checadas este día.</EmptyNote>
      : <ul aria-label="Checadas del día" className="divide-y divide-[rgba(15,23,42,0.06)]">{punches.map((p) => <PunchRow key={p.id} punch={p} date={board.date} />)}</ul>;
  }
  if (error) return <ErrorBlock message={error} onRetry={() => { setError(null); setAttempt((n) => n + 1); }} />;
  return (
    <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-[var(--unilabor-neutral)]">
      <Loader2 size={16} className="animate-spin" /> Cargando checadas…
    </p>
  );
};

interface PersonPunchesModalProps {
  person: LivePerson;
  board: LiveBoard;
  position: number;
  total: number;
  onPrevious: () => void;
  onNext: () => void;
  onClose: () => void;
}

const navButtonClass =
  'inline-flex h-[42px] items-center gap-1.5 px-4 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] disabled:cursor-not-allowed disabled:opacity-40';

/** Detalle de las checadas del dia de un colaborador, con paso al anterior y al siguiente de la lista. */
export const PersonPunchesModal = ({ person, board, position, total, onPrevious, onNext, onClose }: PersonPunchesModalProps) => {
  const meta = LIVE_STATUS_META[person.status] ?? LIVE_STATUS_META.no_schedule;
  const facts = [
    ['Esperado', person.expected_start ? `${person.expected_start} – ${person.expected_end ?? '—'}` : '—'],
    ['Entrada', formatTime(person.clock_in_at)],
    ['Salida', formatTime(person.clock_out_at)],
    ['Retardo', person.late_minutes > 0 ? `${person.late_minutes} min` : '—'],
  ];
  return (
    <ModalShell
      title={person.full_name}
      subtitle={[person.code, person.area, person.branch_name, formatDate(board.date)].filter(Boolean).join(' · ')}
      widthClass="max-w-lg"
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[var(--unilabor-neutral)]">{position} de {total}</span>
          <div role="group" aria-label="Cambiar de colaborador" className="inline-flex overflow-hidden rounded-xl border border-[rgba(15,23,42,0.18)] bg-white">
            <button type="button" aria-label="Anterior colaborador" className={navButtonClass} disabled={position <= 1} onClick={onPrevious}>
              <ChevronLeft size={16} /> Anterior
            </button>
            <button type="button" aria-label="Siguiente colaborador" className={`${navButtonClass} border-l border-[rgba(15,23,42,0.12)]`} disabled={position >= total} onClick={onNext}>
              Siguiente <ChevronRight size={16} />
            </button>
          </div>
        </div>
      }
    >
      {/* Alto fijo: los botones no se mueven al pasar de un colaborador a otro. */}
      <div className="h-[min(24rem,55vh)] space-y-4 overflow-y-auto">
        <span className="inline-flex items-center gap-2 text-sm font-semibold" style={{ color: meta.color }}>
          <StatusDot color={meta.color} /> {meta.label}
        </span>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-[var(--unilabor-neutral)]">{label}</dt>
              <dd className="whitespace-nowrap text-sm font-semibold text-[var(--unilabor-ink)]">{value}</dd>
            </div>
          ))}
        </dl>
        <DayPunchList key={`${person.employee_id}|${board.date}`} person={person} board={board} />
      </div>
    </ModalShell>
  );
};
