import { useEffect, useState } from 'react';
import { clarificationFile, getClarification, type ClarificationDetail } from '../../../api/service.api-my-attendance';
import { useLastValue } from '../days/useLastValue';
import { DrawerShell } from '../schedule/DrawerShell';
import { TabStatus } from '../settings/TabStatus';
import { formatDate } from '../shared/format';
import { ClarificationSummary } from './ClarificationSummary';
import { DayDetailView } from './DayDetailView';
import { ResolveForm } from './ResolveForm';

interface Props {
  id: number | null;
  canResolve: boolean;
  onClose: () => void;
  onResolved: () => void;
}

interface ContentProps extends Omit<Props, 'id' | 'onClose'> {
  id: number;
  saving: boolean;
  setSaving: (value: boolean) => void;
}

const Content = ({ id, canResolve, onResolved, saving, setSaving }: ContentProps) => {
  const [detail, setDetail] = useState<ClarificationDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getClarification(id)
      .then((data) => { if (active) { setDetail(data); setFailed(false); } })
      .catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [id, attempt]);

  if (!detail) return <TabStatus loading={!failed} error={failed} onRetry={() => setAttempt((value) => value + 1)} label="Cargando aclaración…" />;
  const { clarification, day } = detail;
  return (
    <div className="space-y-4">
      <div>
        <p className="text-lg font-bold text-[var(--unilabor-ink)]">{clarification.employee.full_name}</p>
        <p className="text-sm text-slate-500">{[formatDate(clarification.work_date), clarification.employee.branch_name].filter(Boolean).join(' · ')}</p>
      </div>
      <ClarificationSummary item={clarification} filePath={clarificationFile(clarification.id)} />
      <DayDetailView day={day} />
      {clarification.status === 'pending' && canResolve ? <ResolveForm detail={detail} saving={saving} setSaving={setSaving} onResolved={onResolved} /> : null}
    </div>
  );
};

/** Solicitud junto al día que corrige, con la respuesta de RH. */
export const ClarificationDrawer = ({ id, onClose, ...rest }: Props) => {
  const shown = useLastValue(id);
  const [saving, setSaving] = useState(false);
  return (
    <DrawerShell open={id !== null} title="Aclaración" onClose={onClose} busy={saving}>
      {shown !== null ? <Content key={shown} id={shown} saving={saving} setSaving={setSaving} {...rest} /> : null}
    </DrawerShell>
  );
};
