import { Activity, CheckCircle2, Download, FileSignature, ListChecks, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  downloadDashboardExcel,
  getAnalyticalCatalogs,
  getAnnualDashboard,
  type AnalyticalBranch,
  type AnnualDashboard,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { AnalyteYearDetail } from '../../components/analytical/dashboard/AnalyteYearDetail';
import { AnnualMatrix } from '../../components/analytical/dashboard/AnnualMatrix';
import { METRIC_OPTIONS, type DashboardMetric } from '../../components/analytical/dashboard/dashboardStyles';
import { AnalyticalPageHeader, EmptyState } from '../../components/analytical/ui/analyticalUi';
import { ANALYTICAL, aGhostButton, aInput, branchButtonLabel } from '../../components/analytical/ui/analyticalStyles';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { QualityStatTile } from '../../components/quality/ui/QualityStatTile';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { notifyError } from '../../utils/notify';

/** El ANA-REG-053 se lleva en el sistema desde 2026. */
const FIRST_YEAR = 2026;

/** Tablero anual por sede: sigma, sesgo e IET de cada analito mes a mes. */
const AnalyticalDashboardPage = () => {
  const navigate = useNavigate();
  const currentYear = new Date().getFullYear();
  const years = useMemo(
    () => Array.from({ length: Math.max(currentYear - FIRST_YEAR + 1, 1) }, (_, i) => currentYear - i),
    [currentYear],
  );
  const [branches, setBranches] = useState<AnalyticalBranch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [year, setYear] = useState(currentYear);
  const [metric, setMetric] = useState<DashboardMetric>('sigma');
  const [data, setData] = useState<AnnualDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    getAnalyticalCatalogs()
      .then((catalogs) => {
        setBranches(catalogs.branches);
        setBranchId((current) => current || String(catalogs.branches[0]?.id ?? ''));
      })
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudieron cargar las sucursales.')));
  }, []);

  const load = useCallback(async () => {
    if (!branchId) return;
    setLoading(true);
    try {
      const dashboard = await getAnnualDashboard(Number(branchId), year);
      setData(dashboard);
      setSelectedId((current) =>
        current && dashboard.analytes.some((a) => a.branch_analyte_id === current)
          ? current
          : (dashboard.analytes.find((a) => Object.keys(a.months).length)?.branch_analyte_id ?? null),
      );
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo cargar el tablero anual.'));
    } finally {
      setLoading(false);
    }
  }, [branchId, year]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportExcel = async () => {
    setExporting(true);
    try {
      await downloadDashboardExcel(Number(branchId), year);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo exportar el tablero.'));
    } finally {
      setExporting(false);
    }
  };

  const totals = data?.totals;
  const acceptablePct = totals?.evaluated ? Math.round((totals.acceptable / totals.evaluated) * 100) : null;
  const selected = data?.analytes.find((a) => a.branch_analyte_id === selectedId) ?? null;

  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={Activity}
        title="Tablero anual"
        subtitle="Sigma, sesgo e índice de error total de cada analito, mes a mes. Toque un analito para ver su evolución."
      >
        <div className="flex flex-wrap items-center gap-3">
          {branches.length > 0 && (
            <div className="overflow-x-auto">
              <QualitySegmented
                accent={ANALYTICAL}
                size="field"
                ariaLabel="Sucursal"
                value={branchId}
                onChange={setBranchId}
                options={branches.map((b) => ({ value: String(b.id), label: branchButtonLabel(b.name), title: b.name }))}
              />
            </div>
          )}
          <select className={aInput.replace('w-full', 'h-[42px] w-auto')} aria-label="Año" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <button type="button" className={aGhostButton} onClick={() => void exportExcel()} disabled={!data || exporting} title="Descargar Excel">
            <Download size={15} /> {exporting ? 'Generando…' : 'Excel'}
          </button>
        </div>
      </AnalyticalPageHeader>

      {totals && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <QualityStatTile
            icon={CheckCircle2}
            tone="emerald"
            index={0}
            label="% aceptables"
            value={acceptablePct ?? 0}
            hint={`${totals.acceptable} de ${totals.evaluated} analito-mes`}
          />
          <QualityStatTile icon={TriangleAlert} tone="amber" index={1} label="Sigma < 4" value={totals.sigma_below_4} hint="analito-mes" />
          <QualityStatTile
            icon={ListChecks}
            tone="sky"
            index={2}
            label="Seguimientos sin cerrar"
            value={totals.followups_open}
            hint={`${totals.followups_closed} cerrados · ${totals.nonconformities} incumpl.`}
            onClick={() => navigate('/analytical/followups')}
          />
          <QualityStatTile
            icon={FileSignature}
            tone="slate"
            index={3}
            label="Registros firmados"
            value={totals.closed_records}
            hint={`de ${totals.expected_records} área-mes con captura`}
            onClick={() => navigate('/analytical/closures')}
          />
        </div>
      )}

      <div className={`${qCard} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <QualitySegmented accent={ANALYTICAL} size="field" ariaLabel="Indicador" value={metric} onChange={setMetric} options={METRIC_OPTIONS} />
          {data && <span className="text-xs text-slate-500">{data.branch.name} · {data.year}</span>}
        </div>
        {loading && !data ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">Cargando…</p>
        ) : !data?.analytes.length ? (
          <EmptyState icon={Activity} title="Sin analitos en esta sucursal" hint="Se asignan en «Por sucursal»." />
        ) : (
          <AnnualMatrix data={data} metric={metric} selectedId={selectedId} onSelect={setSelectedId} />
        )}
      </div>

      {data && selected && (
        <AnalyteYearDetail analyte={selected} months={data.months} onOpenFollowups={() => navigate('/analytical/followups')} />
      )}
    </div>
  );
};

export default AnalyticalDashboardPage;
