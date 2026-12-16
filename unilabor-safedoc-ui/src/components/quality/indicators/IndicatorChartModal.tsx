import { FileText, Gauge, PanelRightOpen } from 'lucide-react';
import type { BoardItem } from '../../../api/service.api-quality-indicators';
import { QualityModal } from '../ui/QualityModal';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { qGhostButton } from '../ui/qualityStyles';
import { GapChart, GapLegend } from './GapChart';
import { GoalChart, GoalLegend } from './GoalChart';
import { AccumulatedSummary } from './IndicatorParts';
import { EYEBROW, FREQUENCY_LABEL } from './indicatorFormat';

interface Props {
  item: BoardItem;
  accumulated: NonNullable<BoardItem['accumulated']>;
  branchName: string;
  year: number;
  opening: boolean;
  onPdf: () => void;
  onDetail: () => void;
  onClose: () => void;
}

/** Desde la tabla: qué tan lejos quedó cada periodo de su meta; un clic en la gráfica abre el detalle. */
export const IndicatorChartModal = ({ item, accumulated, branchName, year, opening, onPdf, onDetail, onClose }: Props) => {
  // Con un solo valor al año no hay periodos que comparar: se usa la barra de avance.
  const annual = item.frequency === 'ANNUAL';
  return (
    <QualityModal
      icon={Gauge}
      eyebrow={EYEBROW}
      title={`${item.number}. ${item.name}`}
      subtitle={`${branchName} · ${year} · ${item.process} · ${FREQUENCY_LABEL[item.frequency]}`}
      onClose={onClose}
      closeOnBackdrop
      widthClass="max-w-5xl"
      footer={
        <>
          <button type="button" className={qGhostButton} disabled={opening} onClick={onPdf}><FileText size={16} /> {opening ? 'Generando…' : 'Ficha PDF'}</button>
          <QualityPrimaryButton onClick={onDetail}><PanelRightOpen size={16} /> Ver detalle</QualityPrimaryButton>
        </>
      }
    >
      <button
        type="button"
        title="Ver detalle"
        onClick={onDetail}
        className="block w-full rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-4"
      >
        <AccumulatedSummary item={item} accumulated={accumulated} />
        <span className="mb-3 mt-4 block">{annual ? <GoalLegend /> : <GapLegend />}</span>
        {annual ? <GoalChart item={item} /> : <GapChart item={item} />}
      </button>
    </QualityModal>
  );
};
