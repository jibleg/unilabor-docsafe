import { Building2, ListOrdered, Plus, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getIndicatorConfiguration, type CatalogIndicator, type IndicatorConfiguration } from '../../api/service.api-quality-indicators';
import { getApiErrorMessage } from '../../api/service.parsers';
import { BranchSettingsPanel } from '../../components/quality/indicators/BranchSettingsPanel';
import { CatalogPanel } from '../../components/quality/indicators/CatalogPanel';
import { IndicatorDrawer } from '../../components/quality/indicators/IndicatorDrawer';
import { QualityPageHeader, QualityPrimaryButton } from '../../components/quality/ui/QualityPageHeader';
import { QualityTabs } from '../../components/quality/ui/QualityTabs';
import { notifyError } from '../../utils/notify';

const TABS = [
  { key: 'catalog', label: 'Catálogo', icon: <ListOrdered size={16} /> },
  { key: 'branches', label: 'Por unidad', icon: <Building2 size={16} /> },
];

/** Configuración de los indicadores: ficha de cada uno y qué mide cada unidad. */
const IndicatorConfigurationPage = () => {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'branches' ? 'branches' : 'catalog';
  const [configuration, setConfiguration] = useState<IndicatorConfiguration | null>(null);
  const [failed, setFailed] = useState(false);
  const [drawer, setDrawer] = useState<{ open: boolean; indicator: CatalogIndicator | null }>({ open: false, indicator: null });

  const load = useCallback(() => {
    getIndicatorConfiguration()
      .then((data) => {
        setConfiguration(data);
        setFailed(false);
      })
      .catch((error) => {
        setFailed(true);
        notifyError(getApiErrorMessage(error, 'No se pudo cargar la configuración.'));
      });
  }, []);

  useEffect(load, [load]);

  const closeDrawer = () => setDrawer((current) => ({ ...current, open: false }));

  return (
    <div className="space-y-5">
      <QualityPageHeader
        icon={SlidersHorizontal}
        title="Configuración de indicadores"
        subtitle="Ficha, meta y semáforo de cada indicador, y quién lo captura en cada unidad."
      />
      <div className="sticky top-0 z-20 flex min-h-[46px] flex-wrap items-center justify-between gap-3">
        <QualityTabs idBase="indicator-config" tabs={TABS} active={tab} ariaLabel="Configuración de indicadores" onChange={(key) => setParams(key === 'catalog' ? {} : { tab: key }, { replace: true })} />
        {tab === 'catalog' && configuration && (
          <QualityPrimaryButton className="h-[42px]" onClick={() => setDrawer({ open: true, indicator: null })}>
            <Plus size={16} /> Nuevo indicador
          </QualityPrimaryButton>
        )}
      </div>
      <div id="indicator-config-panel" role="tabpanel" aria-labelledby={`indicator-config-tab-${tab}`}>
        {!configuration ? (
          <p className="py-10 text-center text-sm text-slate-500">{failed ? 'No se pudo cargar la configuración.' : 'Cargando…'}</p>
        ) : (
          // Los dos quedan montados: al cambiar de pestaña no se vuelve a cargar ni se pierde la unidad elegida.
          <>
            <div hidden={tab !== 'catalog'}>
              <CatalogPanel indicators={configuration.indicators} onEdit={(indicator) => setDrawer({ open: true, indicator })} />
            </div>
            <div hidden={tab !== 'branches'}>
              <BranchSettingsPanel configuration={configuration} />
            </div>
          </>
        )}
      </div>
      <IndicatorDrawer
        open={drawer.open}
        indicator={drawer.indicator}
        nextNumber={Math.max(0, ...(configuration?.indicators ?? []).map((item) => item.number)) + 1}
        onClose={closeDrawer}
        onSaved={() => {
          closeDrawer();
          load();
        }}
      />
    </div>
  );
};

export default IndicatorConfigurationPage;
