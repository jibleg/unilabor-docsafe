import { useEffect, useState } from 'react';
import { listWeeksOverLimit, type WeekOverLimit } from '../../../api/service.api-attendance-days';
import { DrawerShell } from '../schedule/DrawerShell';
import { TabStatus } from '../settings/TabStatus';
import { addDaysIso, formatDateShort } from '../shared/format';

interface ListProps {
  from: string;
  to: string;
  branchId: string;
  employeeId: string;
}

const WeeksList = ({ from, to, branchId, employeeId }: ListProps) => {
  const [weeks, setWeeks] = useState<WeekOverLimit[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    listWeeksOverLimit({ from, to, ...(branchId ? { branch_id: branchId } : {}), ...(employeeId ? { employee_id: employeeId } : {}) })
      .then((data) => { if (active) { setWeeks(data); setFailed(false); } })
      .catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [from, to, branchId, employeeId, attempt]);

  if (!weeks) return <TabStatus loading={!failed} error={failed} onRetry={() => setAttempt((value) => value + 1)} label="Revisando semanas…" />;
  if (weeks.length === 0) return <p className="py-10 text-center text-sm text-[var(--unilabor-neutral)]">Ninguna semana rebasa el límite.</p>;
  return (
    <ul className="divide-y divide-[rgba(15,23,42,0.08)]">
      {weeks.map((week) => (
        <li key={`${week.week_start}-${week.employee.id}`} className="flex items-center justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--unilabor-ink)]" title={week.employee.full_name}>{week.employee.full_name}</p>
            <p className="text-xs text-[var(--unilabor-neutral)]">
              {formatDateShort(week.week_start)} – {formatDateShort(addDaysIso(week.week_start, 6))}{week.employee.branch_name ? ` · ${week.employee.branch_name}` : ''}
            </p>
          </div>
          <p className="whitespace-nowrap text-sm font-bold text-[#b97300]">{week.hours} h <span className="font-normal text-[var(--unilabor-neutral)]">de {week.limit}</span></p>
        </li>
      ))}
    </ul>
  );
};

/** Semanas cuyas horas, sin contar la extra autorizada, rebasan el límite legal del año. */
export const WeeklyLimitDrawer = ({ open, onClose, ...list }: ListProps & { open: boolean; onClose: () => void }) => (
  <DrawerShell open={open} title="Límite semanal" subtitle="Semanas que lo rebasan, sin contar horas extra autorizadas" onClose={onClose}>
    <WeeksList {...list} />
  </DrawerShell>
);
