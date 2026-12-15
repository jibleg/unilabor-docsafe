import { Grid3x3, LayoutDashboard, Layers, Target, TrendingUp, type LucideIcon } from 'lucide-react';
import { useMemo, useState, type ComponentProps } from 'react';
import { useElementWidth } from '../../../hooks/useElementWidth';
import type { AnnualDashboard } from '../../../api/service.api-analytical';
import { QualitySegmented } from '../../quality/ui/QualitySegmented';
import { QualityTabs } from '../../quality/ui/QualityTabs';
import { ANALYTICAL } from '../ui/analyticalStyles';
import { AnnualMatrix } from './AnnualMatrix';
import { branchTabsFor, resolveBranchTab, type BranchTab } from './branchTabs';
import { METRIC_OPTIONS, monthShort, type DashboardMetric } from './dashboardStyles';
import { MethodDecisionChart, type DecisionItem } from './MethodDecisionChart';
import { AttentionList, ClosureLabel, PanelCard, ScopeTable, type ScopeRow } from './OverviewParts';
import { ScopeKpis } from './ScopeKpis';
import { SigmaDistributionChart } from './SigmaDistributionChart';
import { attentionList, bandsFor, decisionPoint, groupByArea, recordsFor, summarize } from './overviewModel';
import { AreaHeading } from '../ui/AreaLabel';

interface Props {
  data: AnnualDashboard;
  /** Área elegida (nivel 3) o null (toda la sede, nivel 2). */
  area: string | null;
  month: string | null;
  /** Pestaña pedida en la URL (`?tab=`), sin validar. */
  tab: string | null;
  onSelectTab: (tab: BranchTab) => void;
  onSelectMonth: (month: string) => void;
  onSelectArea: (area: string) => void;
  onSelectAnalyte: (branchAnalyteId: number) => void;
  onOpenFollowups: () => void;
  onOpenClosures: () => void;
}

const TAB_LABEL: Record<BranchTab, { label: string; icon: LucideIcon }> = {
  summary: { label: 'Resumen', icon: LayoutDashboard },
  areas: { label: 'Áreas', icon: Layers },
  method: { label: 'Método', icon: Target },
  trend: { label: 'Evolución', icon: TrendingUp },
  matrix: { label: 'Matriz anual', icon: Grid3x3 },
};
const TABS_ID = 'analytical-branch';

/** Distribución de sigma dibujada al ancho real del panel. */
const TrendChart = (props: Omit<ComponentProps<typeof SigmaDistributionChart>, 'viewWidth'>) => {
  const { ref, width } = useElementWidth();
  return (
    <div ref={ref}>
      <SigmaDistributionChart {...props} viewWidth={width} />
    </div>
  );
};

/**
 * Niveles 2 y 3: una sede o un área de la sede, una pregunta por pestaña.
 * Resumen: cómo cerró el mes y qué atender. Áreas: cuál va mejor o peor.
 * Método: qué analitos fallan por imprecisión o por sesgo. Evolución: cómo ha
 * cambiado sigma mes a mes. Matriz anual: el valor de cada analito y mes.
 */
export const LevelBranch = ({ data, area, month, tab, onSelectTab, onSelectMonth, onSelectArea, onSelectAnalyte, onOpenFollowups, onOpenClosures }: Props) => {
  const [metric, setMetric] = useState<DashboardMetric>('sigma');
  const analytes = useMemo(() => (area ? data.analytes.filter((a) => a.area_name === area) : data.analytes), [data, area]);
  const { months } = data;
  // La matriz suma por mes (aceptables, registro firmado): con un área elegida, solo esa área.
  const scopedData: AnnualDashboard = useMemo(() => {
    if (!area) return data;
    return {
      ...data,
      analytes,
      by_month: data.by_month.map((m) => {
        const cells = analytes.map((a) => a.months[m.month]).filter(Boolean);
        const acceptable = cells.filter((c) => c!.verdict === 'A').length;
        return {
          ...m,
          evaluated: cells.length,
          acceptable,
          rejected: cells.length - acceptable,
          closures: m.closures.filter((c) => c.area_name === area),
        };
      }),
    };
  }, [data, area, analytes]);
  const summary = summarize(analytes, months, month);
  const attention = attentionList(analytes, months, month);
  const cut = month ? monthShort(month) : '—';
  const scopeName = area ? `${area} · ${data.branch.name}` : data.branch.name;

  const decisionItems: DecisionItem[] = month
    ? analytes.flatMap((a) => {
        const cell = a.months[month];
        const point = cell ? decisionPoint(cell) : null;
        return cell && point
          ? [{ id: a.branch_analyte_id, label: a.analyte_name, sigma: cell.sigma, sigma_label: cell.sigma_label, ...point }]
          : [];
      })
    : [];

  const areaRows: ScopeRow[] = groupByArea(analytes, months, month, data.by_month).map((row) => ({
    key: row.area_name,
    label: <AreaHeading area={row.area_name} bare />,
    summary: row.summary,
    records: row.closure ? <ClosureLabel status={row.closure} /> : undefined,
  }));

  const tabs = branchTabsFor(area, areaRows.length);
  const active = resolveBranchTab(tab, tabs);

  return (
    <div className="space-y-5">
      {area && <AreaHeading area={area} count={analytes.length} />}
      <QualityTabs
        idBase={TABS_ID}
        accent={ANALYTICAL}
        ariaLabel="Secciones del tablero"
        active={active}
        onChange={(key) => onSelectTab(key as BranchTab)}
        tabs={tabs.map((key) => {
          const { label, icon: Icon } = TAB_LABEL[key];
          return { key, label, icon: <Icon size={15} /> };
        })}
      />

      <div id={`${TABS_ID}-panel`} role="tabpanel" aria-labelledby={`${TABS_ID}-tab-${active}`} tabIndex={0} className="space-y-5 rounded-2xl">
        {active === 'summary' && (
          <>
            <ScopeKpis
              summary={summary}
              analytes={analytes}
              month={month}
              onSelectAnalyte={(analyte) => onSelectAnalyte(analyte.branch_analyte_id)}
              records={recordsFor(data.by_month, area)}
              onOpenFollowups={onOpenFollowups}
              onOpenClosures={onOpenClosures}
            />
            <PanelCard title={`Requieren atención · ${cut}`} hint="Del más grave al menos grave. Toque uno para ver su evolución.">
              <AttentionList items={attention} showBranch={false} limit={10} onSelect={(item) => onSelectAnalyte(item.analyte.branch_analyte_id)} />
            </PanelCard>
          </>
        )}

        {active === 'areas' && (
          <PanelCard title="Comparativo por área" hint="Toque un área para concentrar el tablero en ella.">
            <ScopeTable firstColumn="Área" rows={areaRows} month={month} onSelect={onSelectArea} />
          </PanelCard>
        )}

        {active === 'method' && (
          <PanelCard
            title={`Gráfica de decisión del método · ${cut}`}
            hint={`${scopeName}. Ubica cada analito por su imprecisión y su sesgo frente al error total permitido.`}
          >
            {decisionItems.length ? (
              <div className="mx-auto max-w-4xl">
                <MethodDecisionChart items={decisionItems} onSelect={onSelectAnalyte} />
              </div>
            ) : (
              <p className="py-10 text-center text-sm text-slate-500">Sin analitos evaluados en {cut}.</p>
            )}
          </PanelCard>
        )}

        {active === 'trend' && (
          <PanelCard title="Distribución de sigma por mes" hint="Toque un mes para usarlo como corte.">
            <TrendChart months={months} bands={months.map((m) => bandsFor(analytes, m))} highlight={month} onSelectMonth={onSelectMonth} />
          </PanelCard>
        )}

        {active === 'matrix' && (
          <PanelCard
            title="Matriz anual por analito"
            hint="Cada celda es el valor unificado del mes con el color de su criterio. Toque un analito para ver su detalle."
            actions={<QualitySegmented accent={ANALYTICAL} size="sm" ariaLabel="Indicador" value={metric} onChange={setMetric} options={METRIC_OPTIONS} />}
            className="!p-0 [&>header]:px-5 [&>header]:pt-5"
          >
            <AnnualMatrix data={scopedData} metric={metric} selectedId={null} onSelect={onSelectAnalyte} />
          </PanelCard>
        )}
      </div>
    </div>
  );
};
