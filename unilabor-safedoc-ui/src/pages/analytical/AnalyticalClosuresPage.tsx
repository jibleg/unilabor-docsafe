import { FileSignature } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  getAnalyticalCatalogs,
  getClosurePdfUrl,
  getClosurePreviewUrl,
  listClosures,
  type AnalyticalBranch,
  type AreaClosure,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { ClosureActionDrawer, type ClosureAction } from '../../components/analytical/closure/ClosureActionDrawer';
import { ClosureAreaCard } from '../../components/analytical/closure/ClosureAreaCard';
import { AnalyticalPageHeader, EmptyState } from '../../components/analytical/ui/analyticalUi';
import { ANALYTICAL, aInput, branchButtonLabel, previousMonth } from '../../components/analytical/ui/analyticalStyles';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { notifyError } from '../../utils/notify';
import { MonthField } from '../../components/MonthField';

/**
 * Cierre mensual del ANA-REG-053 por sede y area: Elaboró, Revisó y Aprobó,
 * cada quien en su sesión. Con la aprobación se archiva el PDF firmado.
 */
const AnalyticalClosuresPage = () => {
  const [branches, setBranches] = useState<AnalyticalBranch[]>([]);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Sucursal y mes viven en la URL; el mes en curso aún no se puede cerrar.
  const branchId = params.get('branch') ?? String(branches[0]?.id ?? '');
  const paramMonth = params.get('month') ?? '';
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(paramMonth) && paramMonth <= previousMonth() ? paramMonth : previousMonth();
  const update = (patch: { branch?: string; month?: string }) =>
    setParams((prev) => new URLSearchParams({ ...Object.fromEntries(prev), ...patch }), { replace: true });
  const [areas, setAreas] = useState<AreaClosure[]>([]);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState<ClosureAction | null>(null);

  useEffect(() => {
    getAnalyticalCatalogs()
      .then((catalogs) => {
        // Solo sucursales con analitos; incluye las que ya solo tienen historial.
        const list = catalogs.branches.filter((branch) => branch.assigned_analytes > 0);
        setBranches(list);
        if (!list.length) setLoading(false);
      })
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudieron cargar las sucursales.')));
  }, []);

  const load = useCallback(async () => {
    if (!branchId) return;
    setLoading(true);
    try {
      setAreas(await listClosures(Number(branchId), month));
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo cargar el cierre del mes.'));
    } finally {
      setLoading(false);
    }
  }, [branchId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const openPdf = async (getUrl: () => Promise<string>, fail: string) => {
    try {
      const url = await getUrl();
      window.open(url, '_blank', 'noopener');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      notifyError(getApiErrorMessage(error, fail));
    }
  };

  const branchName = branches.find((b) => String(b.id) === branchId)?.name ?? '';

  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={FileSignature}
        title="Cierre mensual"
        subtitle="ANA-REG-053 por área: elabora, revisa y aprueba cada quien en su sesión. Con la primera firma el mes se bloquea."
      >
        <div className="flex flex-wrap items-center gap-3">
          {branches.length > 0 && (
            <div className="overflow-x-auto">
              <QualitySegmented
                accent={ANALYTICAL}
                size="field"
                ariaLabel="Sucursal"
                value={branchId}
                onChange={(value) => update({ branch: value })}
                options={branches.map((b) => ({ value: String(b.id), label: branchButtonLabel(b.name), title: b.name }))}
              />
            </div>
          )}
          <MonthField
            inputClassName={aInput.replace('w-full', 'w-auto')}
            value={month}
            max={previousMonth()}
            aria-label="Mes"
            onChange={(value) => value && update({ month: value })}
          />
        </div>
      </AnalyticalPageHeader>

      {loading && !areas.length ? (
        <p className={`${qCard} px-6 py-10 text-center text-sm text-slate-500`}>Cargando…</p>
      ) : !areas.length ? (
        <div className={qCard}>
          <EmptyState icon={FileSignature} title="Sin analitos en esta sucursal" hint="Se asignan en «Por sucursal»." />
        </div>
      ) : (
        <div className="space-y-4">
          {areas.map((area) => (
            <ClosureAreaCard
              key={area.area_id}
              area={area}
              onOpen={() => navigate(`/analytical/results?${new URLSearchParams({ branch: branchId, month, area: area.area_name })}`)}
              onSign={() => area.next_slot && setAction({ mode: 'sign', area, slot: area.next_slot })}
              onReopen={() => setAction({ mode: 'reopen', area })}
              onPreview={() =>
                void openPdf(() => getClosurePreviewUrl(Number(branchId), area.area_id, month), 'No se pudo generar la vista previa.')
              }
              onPdf={(id) => void openPdf(() => getClosurePdfUrl(id), 'No se pudo abrir el PDF.')}
            />
          ))}
        </div>
      )}

      <ClosureActionDrawer
        action={action}
        branchId={Number(branchId)}
        branchName={branchName}
        month={month}
        onClose={() => setAction(null)}
        onDone={setAreas}
      />
    </div>
  );
};

export default AnalyticalClosuresPage;
