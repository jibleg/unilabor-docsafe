import { useEffect, useState } from 'react';
import { MessageSquareWarning } from 'lucide-react';
import { getMyDay, type Clarification, type MyMonth } from '../../../api/service.api-my-attendance';
import { primaryButtonClass } from '../employees/ui';
import { useLastValue } from '../days/useLastValue';
import { DrawerShell } from '../schedule/DrawerShell';
import { TabStatus } from '../settings/TabStatus';
import { formatDate, formatDateShort } from '../shared/format';
import { ClarificationForm } from './ClarificationForm';
import { ClarificationSummary } from './ClarificationSummary';
import { daysLeftText } from './clarificationHelpers';
import { DayDetailView } from './DayDetailView';

type Loaded = Awaited<ReturnType<typeof getMyDay>>;

interface ContentProps {
  date: string;
  month: MyMonth;
  saving: boolean;
  setSaving: (value: boolean) => void;
  onSent: () => void;
}

const Content = ({ date, month, saving, setSaving, onSent }: ContentProps) => {
  const [day, setDay] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let active = true;
    getMyDay(date)
      .then((data) => { if (active) { setDay(data); setFailed(false); } })
      .catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [date, attempt]);

  if (!day) return <TabStatus loading={!failed} error={failed} onRetry={() => setAttempt((value) => value + 1)} label="Cargando el día…" />;
  const mine: Clarification[] = month.clarifications.filter((item) => item.work_date === date);
  const pending = mine.some((item) => item.status === 'pending');
  const closed = date < month.today;

  return (
    <div className="space-y-4">
      <DayDetailView day={day} />
      {mine.map((item) => <ClarificationSummary key={item.id} item={item} />)}
      {asking ? (
        <ClarificationForm date={date} day={day} saving={saving} setSaving={setSaving} onCancel={() => setAsking(false)} onSent={onSent} />
      ) : closed && !pending && month.profile.enabled ? (
        day.days_left === null ? (
          <p className="text-sm text-slate-500">El plazo para aclarar este día venció el {formatDate(day.deadline)}.</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">Puedes aclararlo hasta el {formatDate(day.deadline)} ({daysLeftText(day.days_left, month.clarification_rule.day_type)}).</p>
            <button type="button" className={primaryButtonClass} onClick={() => setAsking(true)}><MessageSquareWarning size={16} aria-hidden /> Pedir aclaración</button>
          </div>
        )
      ) : null}
    </div>
  );
};

/** Detalle de un día propio, con la solicitud de aclaración. */
export const MyDayDrawer = ({ date, month, onClose, onSent }: { date: string | null; month: MyMonth; onClose: () => void; onSent: () => void }) => {
  const shown = useLastValue(date);
  const [saving, setSaving] = useState(false);
  return (
    <DrawerShell open={date !== null} title={shown ? formatDateShort(shown) : 'Día'} subtitle="Mi asistencia" onClose={onClose} busy={saving}>
      {shown ? <Content key={shown} date={shown} month={month} saving={saving} setSaving={setSaving} onSent={onSent} /> : null}
    </DrawerShell>
  );
};
