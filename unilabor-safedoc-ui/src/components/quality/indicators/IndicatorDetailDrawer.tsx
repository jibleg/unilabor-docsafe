import { FileText, Gauge } from 'lucide-react';
import type { BoardItem } from '../../../api/service.api-quality-indicators';
import { QualityDrawer } from '../ui/QualityDrawer';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { qCard, qGhostButton } from '../ui/qualityStyles';
import { AccumulatedSummary } from './IndicatorParts';
import { EYEBROW, FREQUENCY_LABEL, periodLabel } from './indicatorFormat';
import { PeriodTable } from './PeriodTable';

interface Props {
  open: boolean;
  item: BoardItem;
  branchName: string;
  year: number;
  opening: boolean;
  onPdf: () => void;
  onClose: () => void;
}

/** Detalle del indicador: periodos, observaciones y ficha técnica. Solo consulta. */
export const IndicatorDetailDrawer = ({ open, item, branchName, year, opening, onPdf, onClose }: Props) => {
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
    <QualityDrawer
      open={open}
      icon={Gauge}
      eyebrow={EYEBROW}
      title={`${item.number}. ${item.name}`}
      subtitle={`${branchName} · ${year} · ${item.process} · ${FREQUENCY_LABEL[item.frequency]}`}
      onClose={onClose}
      widthClass="max-w-3xl"
      footer={
        <>
          <button type="button" className={qGhostButton} onClick={onClose}>Cerrar</button>
          <QualityPrimaryButton onClick={onPdf} disabled={opening}><FileText size={16} /> {opening ? 'Generando…' : 'Ficha PDF'}</QualityPrimaryButton>
        </>
      }
    >
      <div className="space-y-6">
        {accumulated ? (
          <AccumulatedSummary item={item} accumulated={accumulated} />
        ) : (
          <p className="text-sm text-slate-600">Sin resultados capturados en {year}.</p>
        )}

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
    </QualityDrawer>
  );
};
