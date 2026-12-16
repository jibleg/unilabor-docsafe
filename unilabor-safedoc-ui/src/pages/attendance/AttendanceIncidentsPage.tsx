import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { countPendingClarifications } from '../../api/service.api-my-attendance';
import { ClarificationsTab } from '../../components/attendance/clarifications/ClarificationsTab';
import { IncidentsTab } from '../../components/attendance/incidents/IncidentsTab';
import { PageTabs } from '../../components/attendance/shared/PageTabs';

export const AttendanceIncidentsPage = () => {
  const [params, setParams] = useSearchParams();
  const active = params.get('tab') === 'clarifications' ? 'clarifications' : 'incidents';
  const [pending, setPending] = useState(0);

  // El contador es un apoyo: si falla, la pestaña sigue disponible.
  const loadPending = useCallback(() => countPendingClarifications().then(setPending).catch(() => undefined), []);
  useEffect(() => {
    void loadPending();
  }, [loadPending]);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-[var(--color-brand-700)]">Incidencias</h1>
      <PageTabs
        label="Secciones de incidencias"
        tabs={[{ id: 'incidents', label: 'Incidencias' }, { id: 'clarifications', label: 'Aclaraciones', badge: pending }]}
        active={active}
        onChange={(tab) => setParams(tab === 'incidents' ? {} : { tab }, { replace: true })}
      />
      {active === 'incidents' ? <IncidentsTab /> : <ClarificationsTab onResolved={() => void loadPending()} />}
    </div>
  );
};
