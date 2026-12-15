import { AlertTriangle, BarChart3, CheckCircle2, ClipboardCheck, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getAnalyticalCatalogs, getMonthResults, type AnalyticalBranch, type SheetItem } from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { CaptureHistoryModal } from '../../components/analytical/CaptureHistoryModal';
import { FollowupDrawer } from '../../components/analytical/followup/FollowupDrawer';
import { ResultDetailDrawer } from '../../components/analytical/results/ResultDetailDrawer';
import { ResultsTable } from '../../components/analytical/results/ResultsTable';
import { filterResults, parseResultsFilter, type ResultsFilter } from '../../components/analytical/results/resultsFilter';
import { AreaChip } from '../../components/analytical/ui/AreaChip';
import { AnalyticalPageHeader, EmptyState } from '../../components/analytical/ui/analyticalUi';
import { ANALYTICAL, aInput, branchButtonLabel, previousMonth, thisMonth } from '../../components/analytical/ui/analyticalStyles';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { QualityStatTile } from '../../components/quality/ui/QualityStatTile';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { notifyError } from '../../utils/notify';
import { MonthField } from '../../components/MonthField';

const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;

/**
 * Resultados del mes por sucursal: el ANA-REG-053 calculado. Sucursal, mes, área,
 * filtro y analito abierto viven en la URL: otras páginas enlazan a su detalle.
 */
const AnalyticalResultsPage = () => {
  const [params, setParams] = useSearchParams();
  const [branches, setBranches] = useState<AnalyticalBranch[]>([]);
  const [items, setItems] = useState<SheetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [followupId, setFollowupId] = useState<number | null>(null);
  const [historyOf, setHistoryOf] = useState<SheetItem | null>(null);

  const branchId = params.get('branch') ?? String(branches[0]?.id ?? '');
  const paramMonth = params.get('month') ?? '';
  const month = MONTH.test(paramMonth) ? paramMonth : previousMonth();
  const area = params.get('area');
  const filter = parseResultsFilter(params.get('filter'));
  const openId = Number(params.get('open')) || null;

  /** Cambia los parámetros indicados; `null` los quita. */
  const update = (patch: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );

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
      setItems(await getMonthResults(Number(branchId), month));
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron cargar los resultados.'));
    } finally {
      setLoading(false);
    }
  }, [branchId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const scoped = area ? items.filter((item) => item.area_name === area) : items;
  const count = (kind: ResultsFilter) => filterResults(scoped, kind).length;
  const visible = filterResults(scoped, filter);
  /** Tarjeta como filtro: pulsarla de nuevo muestra todo. */
  const tile = (kind: ResultsFilter) => ({
    value: count(kind),
    active: filter === kind,
    onClick: () => update({ filter: filter === kind ? null : kind, open: null }),
  });

  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={BarChart3}
        title="Resultados del mes"
        subtitle="Toque un analito para ver su detalle."
      >
        <div className="flex flex-wrap items-center gap-3">
          {branches.length > 0 && (
            <div className="overflow-x-auto">
              <QualitySegmented
                accent={ANALYTICAL}
                size="field"
                ariaLabel="Sucursal"
                value={branchId}
                onChange={(value) => update({ branch: value, area: null, filter: null, open: null })}
                options={branches.map((b) => ({ value: String(b.id), label: branchButtonLabel(b.name), title: b.name }))}
              />
            </div>
          )}
          <MonthField
            inputClassName={aInput.replace('w-full', 'w-auto')}
            value={month}
            max={thisMonth()}
            aria-label="Mes"
            onChange={(value) => value && update({ month: value })}
          />
          {area && <AreaChip area={area} onClear={() => update({ area: null })} />}
        </div>
      </AnalyticalPageHeader>

      {items.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <QualityStatTile icon={ClipboardCheck} tone="slate" index={0} label="Capturados" hint={`de ${scoped.length} analitos`} {...tile('captured')} />
          <QualityStatTile icon={CheckCircle2} tone="emerald" index={1} label="Aceptables" {...tile('accepted')} />
          <QualityStatTile icon={XCircle} tone="rose" index={2} label="No aceptables" {...tile('rejected')} />
          <QualityStatTile icon={AlertTriangle} tone="amber" index={3} label="Con avisos" {...tile('alerts')} />
        </div>
      )}

      <div className={`${qCard} overflow-hidden`}>
        {loading && !items.length ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">Cargando…</p>
        ) : !items.length ? (
          <EmptyState icon={BarChart3} title="Sin analitos en esta sucursal" hint="Se asignan en «Por sucursal»." />
        ) : !visible.length ? (
          <EmptyState icon={BarChart3} title="Ningún analito en este caso" hint="Pulse de nuevo la tarjeta para ver todos." />
        ) : (
          <ResultsTable items={visible} onOpen={(id) => update({ open: String(id) })} />
        )}
      </div>
      <ResultDetailDrawer
        item={items.find((item) => item.branch_analyte_id === openId) ?? null}
        month={month}
        onClose={() => update({ open: null })}
        onOpenFollowup={setFollowupId}
        onOpenHistory={setHistoryOf}
      />
      {historyOf && (
        <CaptureHistoryModal
          branchAnalyteId={historyOf.branch_analyte_id}
          analyteName={historyOf.analyte_name}
          month={month}
          onClose={() => setHistoryOf(null)}
        />
      )}
      <FollowupDrawer followupId={followupId} onClose={() => setFollowupId(null)} onChanged={() => void load()} />
    </div>
  );
};

export default AnalyticalResultsPage;
