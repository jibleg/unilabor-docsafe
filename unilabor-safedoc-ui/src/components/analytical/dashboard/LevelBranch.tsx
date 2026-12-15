import { useMemo, useState } from 'react';
import type { AnnualDashboard } from '../../../api/service.api-analytical';
import { QualitySegmented } from '../../quality/ui/QualitySegmented';
import { ANALYTICAL } from '../ui/analyticalStyles';
import { AnnualMatrix } from './AnnualMatrix';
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
  onSelectMonth: (month: string) => void;
  onSelectArea: (area: string) => void;
  onSelectAnalyte: (branchAnalyteId: number) => void;
  onOpenFollowups: () => void;
  onOpenClosures: () => void;
}

/**
 * Niveles 2 y 3: una sede (con su comparativo por área) o un área de la sede.
 * Gráfica de decisión del método del mes de corte, prioridades, distribución de
 * sigma por mes y la matriz anual analito × mes.
 */
export const LevelBranch = ({ data, area, month, onSelectMonth, onSelectArea, onSelectAnalyte, onOpenFollowups, onOpenClosures }: Props) => {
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

  return (
    <div className="space-y-5">
      {area && <AreaHeading area={area} count={analytes.length} />}
      <ScopeKpis
        summary={summary}
        analytes={analytes}
        month={month}
        onSelectAnalyte={(analyte) => onSelectAnalyte(analyte.branch_analyte_id)}
        records={recordsFor(data.by_month, area)}
        onOpenFollowups={onOpenFollowups}
        onOpenClosures={onOpenClosures}
      />

      <div className="grid gap-5 xl:grid-cols-5">
        <PanelCard
          className="xl:col-span-3"
          title={`Gráfica de decisión del método · ${cut}`}
          hint={`${scopeName}. Ubica cada analito por su imprecisión y su sesgo frente al error total permitido.`}
        >
          {decisionItems.length ? (
            <MethodDecisionChart items={decisionItems} onSelect={onSelectAnalyte} />
          ) : (
            <p className="py-10 text-center text-sm text-slate-500">Sin analitos evaluados en {cut}.</p>
          )}
        </PanelCard>
        <div className="space-y-5 xl:col-span-2">
          <PanelCard title={`Requieren atención · ${cut}`} hint="Del más grave al menos grave. Toque uno para ver su evolución.">
            <AttentionList items={attention} showBranch={false} limit={5} onSelect={(item) => onSelectAnalyte(item.analyte.branch_analyte_id)} />
          </PanelCard>
          <PanelCard title="Distribución de sigma por mes" hint="Toque un mes para usarlo como corte.">
            <SigmaDistributionChart months={months} bands={months.map((m) => bandsFor(analytes, m))} highlight={month} onSelectMonth={onSelectMonth} viewWidth={420} />
          </PanelCard>
        </div>
      </div>

      {!area && areaRows.length > 1 && (
        <PanelCard title="Comparativo por área" hint="Toque un área para concentrar el tablero en ella.">
          <ScopeTable firstColumn="Área" rows={areaRows} month={month} onSelect={onSelectArea} />
        </PanelCard>
      )}

      <PanelCard
        title="Matriz anual por analito"
        hint="Cada celda es el valor unificado del mes con el color de su criterio. Toque un analito para ver su detalle."
        actions={<QualitySegmented accent={ANALYTICAL} size="sm" ariaLabel="Indicador" value={metric} onChange={setMetric} options={METRIC_OPTIONS} />}
        className="!p-0 [&>header]:px-5 [&>header]:pt-5"
      >
        <AnnualMatrix data={scopedData} metric={metric} selectedId={null} onSelect={onSelectAnalyte} />
      </PanelCard>
    </div>
  );
};
