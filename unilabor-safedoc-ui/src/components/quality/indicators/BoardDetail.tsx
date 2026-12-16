import { FileText, PanelRightOpen } from 'lucide-react';
import type { BoardItem } from '../../../api/service.api-quality-indicators';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { qCard, qGhostButton } from '../ui/qualityStyles';
import { GoalChart, GoalLegend } from './GoalChart';
import { IndicatorList } from './IndicatorList';
import { AccumulatedSummary, LightDot } from './IndicatorParts';
import { FREQUENCY_LABEL } from './indicatorFormat';

interface Props {
  items: BoardItem[];
  item: BoardItem;
  year: number;
  opening: boolean;
  onSelect: (item: BoardItem) => void;
  onPdf: () => void;
  onDetail: () => void;
}

/** Los indicadores con su semáforo y, del elegido, la gráfica del año; un clic en ella abre el detalle. */
export const BoardDetail = ({ items, item, year, opening, onSelect, onPdf, onDetail }: Props) => (
  <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
    <IndicatorList items={items} selectedId={item.branch_indicator_id} onSelect={onSelect} mark={(entry) => <LightDot light={entry.accumulated?.light ?? null} text={entry.accumulated ? undefined : 'Sin datos'} />} />
    <article className={`${qCard} min-w-0 p-5 lg:sticky lg:top-20`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-lg font-semibold leading-snug text-slate-900">{item.name}</h2>
          <p className="mt-1 text-sm text-slate-600">{item.process} · {FREQUENCY_LABEL[item.frequency]}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={qGhostButton} disabled={opening} onClick={onPdf}><FileText size={16} /> {opening ? 'Generando…' : 'Ficha PDF'}</button>
          <QualityPrimaryButton onClick={onDetail}><PanelRightOpen size={16} /> Ver detalle</QualityPrimaryButton>
        </div>
      </header>
      {item.accumulated ? (
        <button
          type="button"
          title="Ver detalle"
          onClick={onDetail}
          className="mt-5 block w-full rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-4"
        >
          <AccumulatedSummary item={item} accumulated={item.accumulated} />
          <span className="mb-2 mt-5 block"><GoalLegend /></span>
          {/* Al cambiar de indicador no se arrastra el periodo que estaba señalado. */}
          <GoalChart key={item.branch_indicator_id} item={item} />
        </button>
      ) : (
        <p className="mt-5 rounded-xl border border-dashed border-slate-300 px-6 py-16 text-center text-sm text-slate-600">Sin resultados capturados en {year}.</p>
      )}
    </article>
  </div>
);
