import { History } from 'lucide-react';
import type { DayDetail } from '../../../api/service.api-my-attendance';
import { causeLabel, versionChanges } from '../days/dayVersions';
import { reasonLabel } from '../days/dayHelpers';
import { labelClass } from '../employees/ui';
import { methodLabel, punchTypeLabel, REVIEW_LABEL } from '../punches/punchHelpers';
import { DAY_RESULT_COLOR, DAY_RESULT_LABEL } from '../shared/dayResult';
import { formatDateTime } from '../shared/format';

const hours = (value: number | null) => (value === null ? '—' : `${value} h`);

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className={labelClass}>{label}</dt>
    <dd className="text-sm font-semibold text-[var(--unilabor-ink)]">{value}</dd>
  </div>
);

const sourceText = (source: string, method: Parameters<typeof methodLabel>[0]) =>
  source === 'manual' ? 'Captura de RH' : source === 'contingency' ? 'Contingencia' : `Reloj · ${methodLabel(method)}`;

/** Resultado, checadas y correcciones de un día. */
export const DayDetailView = ({ day }: { day: DayDetail }) => {
  const { result, punches, versions } = day;
  const corrections = versions.slice(0, -1);
  return (
    <div className="space-y-4">
      {result ? (
        <section className="space-y-3 rounded-2xl border border-[rgba(15,23,42,0.1)] p-4">
          <p className="text-sm font-bold" style={{ color: DAY_RESULT_COLOR[result.day_result] }}>
            {result.incident_name ?? DAY_RESULT_LABEL[result.day_result] ?? result.day_result}
            {result.reason && !result.incident_name ? <span className="ml-2 font-normal text-slate-500">{reasonLabel(result.reason)}</span> : null}
          </p>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Fact label="Turno" value={result.expected_start_time ? `${result.expected_start_time} – ${result.expected_end_time}` : 'Sin turno'} />
            <Fact label="Ordinarias" value={hours(result.ordinary_hours)} />
            <Fact label="Extra" value={hours(result.overtime_hours)} />
            <Fact label="Descanso" value={result.break_minutes === null ? '—' : `${result.break_minutes} min`} />
          </dl>
          {result.unauthorized_hours > 0 ? <p className="text-xs text-slate-500">{result.unauthorized_hours} h sobre el turno, sin autorizar.</p> : null}
        </section>
      ) : (
        <p className="rounded-2xl border border-dashed border-[rgba(15,23,42,0.2)] p-4 text-center text-sm text-slate-500">Este día aún no se cierra.</p>
      )}

      <section>
        <h3 className="mb-2 text-sm font-bold text-[var(--color-brand-700)]">Checadas</h3>
        {punches.length === 0 ? <p className="text-sm text-slate-500">Sin checadas.</p> : (
          <ul className="divide-y divide-[rgba(15,23,42,0.08)] rounded-2xl border border-[rgba(15,23,42,0.1)]">
            {punches.map((punch) => (
              <li key={punch.id} className={`px-4 py-2 text-sm ${punch.review_status === 'rejected' ? 'line-through opacity-60' : ''}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-[var(--unilabor-ink)]">{formatDateTime(punch.punched_at)}</span>
                  <span className="text-xs text-slate-500">
                    {[punch.punch_type ? punchTypeLabel(punch.punch_type) : null, sourceText(punch.source, punch.verification_method), punch.review_status === 'none' ? null : REVIEW_LABEL[punch.review_status]].filter(Boolean).join(' · ')}
                  </span>
                </div>
                {punch.manual_justification ? <p className="text-xs text-slate-500">{punch.manual_justification}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {corrections.length > 0 ? (
        <section>
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--color-brand-700)]"><History size={15} aria-hidden /> Correcciones</h3>
          <ul className="space-y-2">
            {corrections.map((version, index) => (
              <li key={version.version} className="rounded-2xl border border-[rgba(15,23,42,0.1)] px-4 py-2 text-xs text-slate-600">
                <p className="font-semibold text-[var(--unilabor-ink)]">{formatDateTime(version.created_at)} · {causeLabel(version.cause)}</p>
                {version.note ? <p>{version.note}</p> : null}
                <p>{versionChanges(version, versions[index + 1]).map((change) => `${change.label}: ${change.before} → ${change.after}`).join(' · ')}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
};
