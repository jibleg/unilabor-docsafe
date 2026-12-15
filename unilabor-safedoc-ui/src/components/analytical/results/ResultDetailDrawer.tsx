import { BarChart3 } from 'lucide-react';
import { useState } from 'react';
import type { SheetItem } from '../../../api/service.api-analytical';
import { QualityDrawer } from '../../quality/ui/QualityDrawer';
import { NoDataNotice } from '../NoDataParts';
import { IndicatorsTable } from '../PerformanceParts';
import { ANALYTICAL, EYEBROW, monthLabel, ruleText, statusOf } from '../ui/analyticalStyles';
import { AreaTag } from '../ui/AreaLabel';
import { attentionRows } from './attention';
import { Attention, CaptureData, ResultSummary, Section } from './ResultParts';

interface Props {
  item: SheetItem | null;
  /** AAAA-MM */
  month: string;
  onClose: () => void;
  onOpenFollowup: (id: number) => void;
  onOpenHistory: (item: SheetItem) => void;
}

const Summary = ({ item }: { item: SheetItem }) => {
  const p = item.performance;
  if (p) return <ResultSummary sigma={p.unified.sigma} sigmaLabel={p.sigma_label} verdict={p.verdict} rule={ruleText(p.westgard)} control={item.control} />;
  // Sin límite o sin datos ya lo dicen el aviso y la justificación.
  return item.limit && !item.no_data ? <p className="text-sm text-slate-600">{statusOf(item).label}: todavía no hay resultado de este mes.</p> : null;
};

/** Ficha de un analito en el mes: resultado, avisos, indicadores por nivel y captura. */
export const ResultDetailDrawer = ({ item, month, onClose, onOpenFollowup, onOpenHistory }: Props) => {
  // El panel sale deslizándose: conserva el último analito mientras se cierra.
  const [shown, setShown] = useState(item);
  if (item && item !== shown) setShown(item);

  return (
    <QualityDrawer
      open={item !== null}
      onClose={onClose}
      accent={ANALYTICAL}
      eyebrow={EYEBROW}
      icon={BarChart3}
      title={shown?.analyte_name ?? 'Resultado'}
      subtitle={
        shown && (
          <>
            <AreaTag area={shown.area_name} /> {[monthLabel(month), shown.asset_label].filter(Boolean).join(' · ')}
          </>
        )
      }
    >
      {shown && (
        <div key={shown.branch_analyte_id} className="space-y-6">
          <Summary item={shown} />
          {shown.no_data && <NoDataNotice record={shown.no_data} analyteName={shown.analyte_name} month={month} canVoid={false} onVoided={() => undefined} />}
          <Attention rows={attentionRows(shown)} onOpenFollowup={onOpenFollowup} />
          {shown.performance && (
            <Section title="Indicadores por nivel">
              <IndicatorsTable performance={shown.performance} limit={shown.limit} />
              {shown.limit && (
                <p className="text-xs text-slate-500">
                  Permitido: {shown.limit.source_name}, desde {monthLabel(shown.limit.valid_from)}
                </p>
              )}
            </Section>
          )}
          <CaptureData item={shown} onOpenHistory={onOpenHistory} />
        </div>
      )}
    </QualityDrawer>
  );
};
