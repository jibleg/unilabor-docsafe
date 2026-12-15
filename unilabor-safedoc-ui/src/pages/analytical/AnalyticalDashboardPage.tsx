import { Activity, Download } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  downloadDashboardExcel,
  getAnalyticalOverview,
  getAnnualDashboard,
  type AnalyticalOverview,
  type AnnualDashboard,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { MonthField } from '../../components/MonthField';
import { AnalyteYearDetail } from '../../components/analytical/dashboard/AnalyteYearDetail';
import { ANALYTE_TABS } from '../../components/analytical/dashboard/analyteTabs';
import { BRANCH_TABS } from '../../components/analytical/dashboard/branchTabs';
import { LevelAllBranches } from '../../components/analytical/dashboard/LevelAllBranches';
import { LevelBranch } from '../../components/analytical/dashboard/LevelBranch';
import { DrillBreadcrumb, type Crumb } from '../../components/analytical/dashboard/OverviewParts';
import { defaultCutMonth } from '../../components/analytical/dashboard/overviewModel';
import { AnalyticalPageHeader, EmptyState } from '../../components/analytical/ui/analyticalUi';
import { ANALYTICAL, aGhostButton, aInput, branchButtonLabel } from '../../components/analytical/ui/analyticalStyles';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { notifyError } from '../../utils/notify';

/** El ANA-REG-053 se lleva en el sistema desde 2026. */
const FIRST_YEAR = 2026;
const ALL = 'all';

/**
 * Tablero de desempeño analítico, de lo general a lo particular:
 *   1. Todas las sedes → 2. Sede → 3. Área → 4. Analito.
 * El nivel, el año, el mes de corte y la pestaña de la sede viven en la URL (atrás/adelante y enlaces
 * compartibles). El panorama general se pide una vez por año; el detalle de una
 * sede, al entrar a ella.
 */
const AnalyticalDashboardPage = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const currentYear = new Date().getFullYear();
  const years = useMemo(
    () => Array.from({ length: Math.max(currentYear - FIRST_YEAR + 1, 1) }, (_, i) => currentYear - i),
    [currentYear],
  );
  const year = Number(params.get('year')) || currentYear;
  const branchId = Number(params.get('branch')) || null;
  const area = params.get('area');
  const analyteId = Number(params.get('analyte')) || null;

  const [overview, setOverview] = useState<AnalyticalOverview | null>(null);
  const [detail, setDetail] = useState<AnnualDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  /** Aumenta al cambiar un seguimiento, para volver a pedir la sede. */
  const [reload, setReload] = useState(0);

  /** Cambia el nivel o los filtros; `null` quita el parámetro. */
  const update = (patch: Record<string, string | number | null>, options?: { replace: boolean }) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, String(value));
      }
      // La gráfica elegida solo tiene sentido dentro de un analito.
      if (!next.has('analyte')) next.delete('view');
      return next;
    }, options);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    getAnalyticalOverview(year)
      .then((data) => alive && setOverview(data))
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudo cargar el panorama general.')))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [year]);

  useEffect(() => {
    if (!branchId) return;
    let alive = true;
    getAnnualDashboard(branchId, year)
      .then((data) => alive && setDetail(data))
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudo cargar la sede.')));
    return () => {
      alive = false;
    };
  }, [branchId, year, reload]);

  const branchDetail = detail && detail.branch.id === branchId && detail.year === year ? detail : null;
  const allAnalytes = useMemo(() => overview?.branches.flatMap((b) => b.analytes) ?? [], [overview]);
  // Mes de corte: el elegido, o el último mes terminado con algo evaluado.
  const defaultMonth = overview ? defaultCutMonth(allAnalytes, overview.months) : null;
  const paramMonth = params.get('month');
  const month = paramMonth && overview?.months.includes(paramMonth) ? paramMonth : defaultMonth;
  const analyte = branchDetail?.analytes.find((a) => a.branch_analyte_id === analyteId) ?? null;
  /** Evolución de un analito: muestra todo el año, el mes de corte no aplica (tampoco mientras carga). */
  const yearView = analyte !== null || (analyteId !== null && !branchDetail);
  const branchName = overview?.branches.find((b) => b.branch.id === branchId)?.branch.name ?? branchDetail?.branch.name ?? '…';

  const crumbs: Crumb[] = [{ label: 'Todas las sedes', onClick: () => update({ branch: null, area: null, analyte: null, tab: null }) }];
  if (branchId) crumbs.push({ label: branchName, onClick: () => update({ area: null, analyte: null }) });
  if (branchId && (area || analyte)) {
    const areaName = area ?? analyte?.area_name;
    if (areaName) crumbs.push({ label: areaName, isArea: true, onClick: () => update({ area: areaName, analyte: null }) });
  }
  if (analyte) crumbs.push({ label: analyte.analyte_name });

  const exportExcel = async () => {
    if (!branchId) return;
    setExporting(true);
    try {
      await downloadDashboardExcel(branchId, year);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo exportar el tablero.'));
    } finally {
      setExporting(false);
    }
  };

  /** Enlace a otra página del módulo con la sede y el área que se están viendo. */
  const openPage = (path: string, extra: Record<string, string | null> = {}) => {
    const query = new URLSearchParams();
    const scope = { branch: branchId ? String(branchId) : null, area: area ?? analyte?.area_name ?? null, ...extra };
    for (const [key, value] of Object.entries(scope)) if (value) query.set(key, value);
    navigate(`/analytical/${path}?${query}`);
  };

  const shared = {
    month,
    onSelectMonth: (m: string) => update({ month: m }),
    onOpenFollowups: () => openPage('followups'),
    onOpenClosures: () => openPage('closures', { month, area: null }),
  };
  const busy = loading || (Boolean(branchId) && !branchDetail);

  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={Activity}
        title="Tablero de desempeño analítico"
        subtitle="De lo general a lo particular: todas las sedes, una sede, un área y un analito. Toque cualquier renglón o punto para profundizar."
      >
        <div className="flex flex-wrap items-center gap-3">
          {overview && overview.branches.length > 0 && (
            <div className="overflow-x-auto">
              <QualitySegmented
                accent={ANALYTICAL}
                size="field"
                ariaLabel="Sede"
                value={branchId ? String(branchId) : ALL}
                onChange={(value) => update({ branch: value === ALL ? null : value, area: null, analyte: null, ...(value === ALL && { tab: null }) })}
                options={[
                  { value: ALL, label: 'TODAS', title: 'Todas las sedes' },
                  ...overview.branches.map((b) => ({ value: String(b.branch.id), label: branchButtonLabel(b.branch.name), title: b.branch.name })),
                ]}
              />
            </div>
          )}
          <select
            className={aInput.replace('w-full', 'h-[42px] w-auto')}
            aria-label="Año"
            value={year}
            onChange={(e) => update({ year: e.target.value, month: null, analyte: null })}
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          {overview && overview.months.length > 0 && !yearView && (
            <MonthField
              inputClassName={aInput.replace('w-full', 'w-auto')}
              value={month ?? overview.months[overview.months.length - 1]!}
              min={overview.months[0]}
              max={overview.months[overview.months.length - 1]}
              title="Mes de corte"
              aria-label="Mes de corte"
              onChange={(value) => value && update({ month: value })}
            />
          )}
          {branchId && (
            <button type="button" className={aGhostButton} onClick={() => void exportExcel()} disabled={exporting} title="Descargar Excel de la sede">
              <Download size={15} /> {exporting ? 'Generando…' : 'Excel'}
            </button>
          )}
        </div>
      </AnalyticalPageHeader>

      <DrillBreadcrumb crumbs={crumbs} />

      {!overview ? (
        <p className="px-6 py-10 text-center text-sm text-slate-500">Cargando…</p>
      ) : !overview.branches.length ? (
        <EmptyState icon={Activity} title="Sin analitos asignados" hint="Se asignan en «Por sucursal»." />
      ) : (
        // Al recargar se conserva lo anterior, atenuado, en vez de parpadear.
        <div className={`transition-opacity ${busy ? 'pointer-events-none opacity-60' : ''}`}>
          {!branchId ? (
            <LevelAllBranches
              overview={overview}
              {...shared}
              onSelectBranch={(id) => update({ branch: id, area: null, analyte: null })}
              onSelectAnalyte={(id, baId) => update({ branch: id, area: null, analyte: baId })}
            />
          ) : !branchDetail ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500">Cargando la sede…</p>
          ) : analyte ? (
            <AnalyteYearDetail
              key={analyte.branch_analyte_id}
              branchId={branchId}
              analyte={analyte}
              months={branchDetail.months}
              tab={params.get('view')}
              onSelectTab={(view) => update({ view: view === ANALYTE_TABS[0] ? null : view }, { replace: true })}
              onChanged={() => setReload((n) => n + 1)}
              onOpenFollowups={shared.onOpenFollowups}
              onOpenMonth={(m) => openPage('results', { month: m, area: null, open: String(analyte.branch_analyte_id) })}
            />
          ) : (
            <LevelBranch
              data={branchDetail}
              area={area}
              {...shared}
              tab={params.get('tab')}
              // Sin entrada nueva en el historial: Atrás sale del nivel, no recorre pestañas.
              onSelectTab={(tab) => update({ tab: tab === BRANCH_TABS[0] ? null : tab }, { replace: true })}
              onSelectArea={(value) => update({ area: value })}
              onSelectAnalyte={(id) => update({ analyte: id })}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default AnalyticalDashboardPage;
