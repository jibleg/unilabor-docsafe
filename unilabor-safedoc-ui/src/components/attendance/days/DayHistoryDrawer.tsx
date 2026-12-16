import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { listDayVersions, type AttendanceDay, type DayVersion } from '../../../api/service.api-attendance-days';
import { DrawerShell } from '../schedule/DrawerShell';
import { TabStatus } from '../settings/TabStatus';
import { formatDate, formatDateTime } from '../shared/format';
import { causeLabel, versionChanges } from './dayVersions';
import { useLastValue } from './useLastValue';

const History = ({ day }: { day: AttendanceDay }) => {
  const [versions, setVersions] = useState<DayVersion[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    listDayVersions(day.employee.id, day.work_date)
      .then((data) => { if (active) { setVersions(data); setFailed(false); } })
      .catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [day, attempt]);

  if (!versions) return <TabStatus loading={!failed} error={failed} onRetry={() => setAttempt((value) => value + 1)} label="Cargando historial…" />;
  return (
    <ol className="space-y-3">
      {versions.map((version, index) => (
        <li key={version.version} className="rounded-2xl border border-[rgba(15,23,42,0.1)] p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-bold text-[var(--color-brand-700)]">
              Versión {version.version}{index === 0 ? <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">Vigente</span> : null}
            </p>
            <p className="text-xs text-[var(--unilabor-neutral)]">{formatDateTime(version.created_at)}</p>
          </div>
          <p className="text-xs text-[var(--unilabor-neutral)]">
            {[causeLabel(version.cause), version.created_by_name, version.note].filter(Boolean).join(' · ')}
          </p>
          <dl className="mt-2 space-y-1 text-sm">
            {versionChanges(version, versions[index + 1]).map((change) => (
              <div key={change.label} className="flex flex-wrap items-center gap-x-2">
                <dt className="w-36 text-[var(--unilabor-neutral)]">{change.label}</dt>
                <dd className="flex flex-wrap items-center gap-1.5 font-semibold text-[var(--unilabor-ink)]">
                  {change.before !== null ? <><span className="font-normal text-[var(--unilabor-neutral)] line-through">{change.before}</span><ArrowRight size={13} aria-label="cambió a" /></> : null}
                  {change.after}
                </dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
      {versions.length === 0 ? <li className="py-8 text-center text-sm text-[var(--unilabor-neutral)]">Sin historial.</li> : null}
    </ol>
  );
};

/** Versiones del resultado de un día: qué cambió, cuándo, quién y por qué. */
export const DayHistoryDrawer = ({ day, onClose }: { day: AttendanceDay | null; onClose: () => void }) => {
  const shown = useLastValue(day);
  return (
    <DrawerShell open={day !== null} title="Historial" {...(shown ? { subtitle: `${shown.employee.full_name} · ${formatDate(shown.work_date)}` } : {})} onClose={onClose}>
      {shown ? <History key={shown.id} day={shown} /> : null}
    </DrawerShell>
  );
};
