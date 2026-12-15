import { FileText, Gauge } from 'lucide-react';
import type { BoardItem } from '../../../api/service.api-quality-indicators';
import { QualityModal } from '../ui/QualityModal';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { qCard, qGhostButton } from '../ui/qualityStyles';
import { IndicatorChart } from './IndicatorChart';
import { EYEBROW, FREQUENCY_LABEL, LIGHTS, numberText, periodLabel, targetText, valueText } from './indicatorFormat';
import { PeriodTable } from './PeriodTable';

interface Props {
  item: BoardItem;
  branchName: string;
  year: number;
  opening: boolean;
  onPdf: () => void;
  onClose: () => void;
}

/** Ficha del indicador en pantalla: lo mismo que sale en el PDF. Solo consulta. */
export const IndicatorSheetModal = ({ item, branchName, year, opening, onPdf, onClose }: Props) => {
  const { accumulated } = item;
  const notes = item.periods.filter((period) => period.result?.notes);
  const facts: Array<[string, string]> = [
    ['Objetivo de calidad', item.objective],
    ['Fórmula de cálculo', item.formula],
    ['Sentido de la meta', item.direction === 'HIGHER' ? 'Mayor es mejor' : 'Menor es mejor'],
    ['Responsable del seguimiento', item.responsible_label],
    ['Responsable de capturar', item.responsibles.map((person) => person.full_name).join(', ') || 'Sin asignar'],
    ['Fuente de los datos', item.data_source],
    ['Cómo se captura', item.capture_notes || '—'],
  ];

  return (
    <QualityModal
      icon={Gauge}
      eyebrow={EYEBROW}
      title={`${item.number}. ${item.name}`}
      subtitle={`${branchName} · ${year} · ${item.process} · ${FREQUENCY_LABEL[item.frequency]}`}
      onClose={onClose}
      closeOnBackdrop
      widthClass="max-w-4xl"
      heightClass="h-[min(860px,92vh)]"
      footer={
        <>
          <button type="button" className={qGhostButton} onClick={onClose}>Cerrar</button>
          <QualityPrimaryButton onClick={onPdf} disabled={opening}><FileText size={16} /> {opening ? 'Generando…' : 'Ficha PDF'}</QualityPrimaryButton>
        </>
      }
    >
      <div className="space-y-6">
        {accumulated ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <p className="text-3xl font-semibold tabular-nums text-slate-900">{valueText(item.kind, item.unit, accumulated.value)}</p>
            <div className="text-sm text-slate-600">
              <p className="font-medium text-slate-800">Acumulado del año</p>
              <p className="tabular-nums">
                {numberText(accumulated.numerator)}{accumulated.denominator !== null && ` / ${numberText(accumulated.denominator)}`}
                {accumulated.target !== null && ` · Meta ${targetText(item, accumulated.target)}`}
              </p>
            </div>
            {accumulated.light && <span className={`rounded-full px-3 py-1 text-sm font-medium ${LIGHTS[accumulated.light].chip}`}>{LIGHTS[accumulated.light].label}</span>}
          </div>
        ) : (
          <p className="text-sm text-slate-600">Sin resultados capturados en {year}.</p>
        )}

        {accumulated && item.periods.length > 1 && <IndicatorChart item={item} />}

        <div className={`${qCard} overflow-hidden`}><PeriodTable item={item} /></div>

        {notes.length > 0 && (
          <section>
            <h3 className="text-sm font-semibold text-slate-900">Observaciones</h3>
            <dl className="mt-2 space-y-2 text-sm">
              {notes.map((period) => (
                <div key={period.period}>
                  <dt className="font-medium text-slate-700">{periodLabel(item.frequency, period.period)}</dt>
                  <dd className="whitespace-pre-line text-slate-600">{period.result!.notes}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <dl className="grid gap-x-6 gap-y-3 border-t border-slate-100 pt-5 text-sm sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="text-slate-800">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </QualityModal>
  );
};
