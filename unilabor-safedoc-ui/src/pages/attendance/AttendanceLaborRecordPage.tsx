import { useSearchParams } from 'react-router-dom';
import { ExportsTab } from '../../components/attendance/labor-record/ExportsTab';
import { GenerateTab } from '../../components/attendance/labor-record/GenerateTab';
import { PageTabs } from '../../components/attendance/shared/PageTabs';

const TABS = [{ id: 'generate', label: 'Generar' }, { id: 'issued', label: 'Emitidos' }] as const;

/** Registro electrónico de la jornada: el documento que se entrega a la autoridad laboral. */
export const AttendanceLaborRecordPage = () => {
  const [params, setParams] = useSearchParams();
  const active = params.get('tab') === 'issued' ? 'issued' : 'generate';
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[var(--color-brand-700)]">Registro de jornada</h1>
        <p className="text-sm text-slate-500">Documento para la autoridad laboral, con folio y sello.</p>
      </div>
      <PageTabs tabs={TABS} active={active} label="Secciones del registro de jornada" onChange={(tab) => setParams(tab === 'generate' ? {} : { tab }, { replace: true })} />
      {active === 'generate' ? <GenerateTab /> : <ExportsTab />}
    </div>
  );
};
