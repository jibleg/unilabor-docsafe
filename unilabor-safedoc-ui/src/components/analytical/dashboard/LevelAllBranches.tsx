import { useMemo } from 'react';
import type { AnalyticalOverview } from '../../../api/service.api-analytical';
import { monthShort } from './dashboardStyles';
import { AttentionList, PanelCard as Card, ScopeTable, type ScopeRow } from './OverviewParts';
import { ScopeKpis } from './ScopeKpis';
import { SigmaDistributionChart } from './SigmaDistributionChart';
import { attentionList, bandsFor, recordsFor, summarize, type ScopeAnalyte } from './overviewModel';

interface Props {
  overview: AnalyticalOverview;
  month: string | null;
  onSelectMonth: (month: string) => void;
  onSelectBranch: (branchId: number) => void;
  onSelectAnalyte: (branchId: number, branchAnalyteId: number) => void;
  onOpenFollowups: () => void;
  onOpenClosures: () => void;
}


/** Nivel 1: todas las sedes. Resumen, distribución de sigma por mes, comparativo por sede y prioridades. */
export const LevelAllBranches = ({ overview, month, onSelectMonth, onSelectBranch, onSelectAnalyte, onOpenFollowups, onOpenClosures }: Props) => {
  const analytes: ScopeAnalyte[] = useMemo(
    () => overview.branches.flatMap((b) => b.analytes.map((a) => ({ ...a, branch_id: b.branch.id, branch_name: b.branch.name }))),
    [overview],
  );
  const { months } = overview;
  const summary = summarize(analytes, months, month);
  const records = overview.branches.reduce(
    (acc, b) => {
      const r = recordsFor(b.by_month, null);
      return { closed: acc.closed + r.closed, expected: acc.expected + r.expected };
    },
    { closed: 0, expected: 0 },
  );
  const attention = attentionList(analytes, months, month);
  const rows: ScopeRow[] = overview.branches.map((b) => {
    const closures = b.by_month.find((m) => m.month === month)?.closures ?? [];
    return {
      key: String(b.branch.id),
      label: b.branch.name,
      summary: summarize(b.analytes, months, month),
      records: closures.length ? `${closures.filter((c) => c.status === 'CLOSED').length} de ${closures.length} áreas` : undefined,
    };
  });
  const cut = month ? monthShort(month) : '—';

  return (
    <div className="space-y-5">
      <ScopeKpis
        summary={summary}
        analytes={analytes}
        month={month}
        records={records}
        onSelectAnalyte={(analyte) => onSelectAnalyte(analyte.branch_id!, analyte.branch_analyte_id)}
        onOpenFollowups={onOpenFollowups}
        onOpenClosures={onOpenClosures}
      />

      <div className="grid gap-5 xl:grid-cols-5">
        <Card
          className="xl:col-span-3"
          title="Distribución de sigma por mes · todas las sedes"
          hint="Proporción de analitos evaluados en cada categoría de sigma. Lo deseable: que el azul crezca y el rojo desaparezca."
        >
          <SigmaDistributionChart
            months={months}
            bands={months.map((m) => bandsFor(analytes, m))}
            highlight={month}
            onSelectMonth={onSelectMonth}
          />
        </Card>
        <Card className="xl:col-span-2" title={`Requieren atención · ${cut}`} hint="Del más grave al menos grave. Toque uno para ver su evolución.">
          <AttentionList
            items={attention}
            showBranch
            onSelect={(item) => onSelectAnalyte(item.analyte.branch_id!, item.analyte.branch_analyte_id)}
          />
        </Card>
      </div>

      <Card title="Comparativo por sede" hint="Toque una sede para ver sus áreas, la gráfica de decisión del método y la matriz anual.">
        <ScopeTable firstColumn="Sede" rows={rows} month={month} onSelect={(key) => onSelectBranch(Number(key))} />
      </Card>
    </div>
  );
};
