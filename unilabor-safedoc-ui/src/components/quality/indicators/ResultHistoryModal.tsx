import { History } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getIndicatorHistory, type CaptureItem, type ResultChange } from '../../../api/service.api-quality-indicators';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { QualityModal } from '../ui/QualityModal';
import { qGhostButton } from '../ui/qualityStyles';
import { EYEBROW, instantText, numberText, periodLabel, valueText } from './indicatorFormat';

interface Props {
  item: CaptureItem;
  period: string;
  onClose: () => void;
}

/** Evidencia de la captura: el valor original y cada cambio, con quién, cuándo y por qué. Solo lectura. */
export const ResultHistoryModal = ({ item, period, onClose }: Props) => {
  const [changes, setChanges] = useState<ResultChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getIndicatorHistory(item.branch_indicator_id, period)
      .then((data) => alive && setChanges(data))
      .catch((err) => alive && setError(getApiErrorMessage(err, 'No se pudo obtener el historial.')));
    return () => {
      alive = false;
    };
  }, [item.branch_indicator_id, period]);

  return (
    <QualityModal
      icon={History}
      eyebrow={EYEBROW}
      title="Historial de la captura"
      subtitle={`${item.name} · ${periodLabel(item.frequency, period)}`}
      onClose={onClose}
      closeOnBackdrop
      widthClass="max-w-xl"
      heightClass="h-[min(600px,88vh)]"
      footer={<button type="button" className={qGhostButton} onClick={onClose}>Cerrar</button>}
    >
      {error && <p className="text-sm text-rose-700">{error}</p>}
      {!changes && !error && <p className="text-sm text-slate-500">Cargando…</p>}
      <ol className="space-y-5">
        {changes?.map((change) => (
          <li key={change.version} className="space-y-1 text-sm text-slate-700">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-base font-semibold tabular-nums text-slate-900">{valueText(item.kind, item.unit, change.value)}</span>
              <span className="tabular-nums">
                {numberText(change.numerator)}{change.denominator !== null && ` / ${numberText(change.denominator)}`}
              </span>
              <span className="ml-auto text-xs text-slate-500">{change.version === 1 ? 'Captura original' : `Cambio ${change.version - 1}`}</span>
            </p>
            <p className="text-xs text-slate-600">{change.changed_by_name ?? '—'} · {instantText(change.changed_at)}</p>
            {change.reason && <p><span className="font-medium">Motivo:</span> {change.reason}</p>}
            {change.notes && <p><span className="font-medium">Observación:</span> {change.notes}</p>}
            {change.unlock_reason && <p className="text-sky-800"><span className="font-medium">Autorizado fuera de plazo:</span> {change.unlock_reason}</p>}
          </li>
        ))}
      </ol>
    </QualityModal>
  );
};
