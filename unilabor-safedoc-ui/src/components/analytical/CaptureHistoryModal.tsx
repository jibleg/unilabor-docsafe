import { ArrowRight, History, PencilLine } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  MEAN_SOURCE_LABELS,
  getCaptureHistory,
  type CaptureChangeField,
  type CaptureFieldChange,
  type CaptureHistory,
  type MeanSource,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { QualityModal } from '../quality/ui/QualityModal';
import { ANALYTICAL, EYEBROW, MODAL_HEIGHT, aGhostButton, monthLabel } from './ui/analyticalStyles';

const FIELD_LABEL: Record<CaptureChangeField, string> = {
  cv: 'CV %',
  mean: 'Media',
  group_mean: 'Media grupo',
  mean_source: 'Origen de la media',
  group_n: 'n grupo',
  lot: 'Lote',
  notes: 'Notas',
};

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

const show = (change: CaptureFieldChange, value: string | number | null) => {
  if (value === null) return '—';
  if (change.field === 'mean_source') return MEAN_SOURCE_LABELS[value as MeanSource] ?? String(value);
  return String(value);
};

interface Props {
  branchAnalyteId: number;
  analyteName: string;
  /** AAAA-MM */
  month: string;
  onClose: () => void;
}

/**
 * Historial de correcciones de la captura de un analito en un mes: quién capturó
 * cada nivel y cada corrección posterior (valor anterior → nuevo, quién, cuándo
 * y el motivo). Solo lectura: el historial nunca se edita ni se borra.
 */
export const CaptureHistoryModal = ({ branchAnalyteId, analyteName, month, onClose }: Props) => {
  const [history, setHistory] = useState<CaptureHistory | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getCaptureHistory(branchAnalyteId, month)
      .then((data) => alive && setHistory(data))
      .catch((err) => alive && setError(getApiErrorMessage(err, 'No se pudo obtener el historial.')));
    return () => {
      alive = false;
    };
  }, [branchAnalyteId, month]);

  return (
    <QualityModal
      icon={History}
      eyebrow={EYEBROW}
      accent={ANALYTICAL}
      title="Historial de correcciones"
      subtitle={`${analyteName} · ${monthLabel(month)}`}
      onClose={onClose}
      closeOnBackdrop
      widthClass="max-w-2xl"
      heightClass={MODAL_HEIGHT}
      footer={<button type="button" className={aGhostButton} onClick={onClose}>Cerrar</button>}
    >
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {!history && !error && <p className="text-sm text-slate-500">Cargando…</p>}
      {history && (
        <div className="space-y-4">
          <section>
            <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Captura original</h4>
            <ul className="space-y-0.5 text-sm text-slate-700">
              {history.levels.map((level) => (
                <li key={level.level}>
                  Nivel {level.level}: {level.captured_by_name ?? '—'} · {dateTime(level.captured_at)}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
              Correcciones ({history.changes.length})
            </h4>
            {history.changes.length === 0 ? (
              <p className="text-sm text-slate-500">Sin correcciones: los valores son los de la captura original.</p>
            ) : (
              <ol className="space-y-3">
                {history.changes.map((change) => (
                  <li key={change.id} className="rounded-xl border border-slate-200 p-3">
                    <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <PencilLine size={13} className="text-slate-400" />
                      <span className="font-semibold text-slate-700">Nivel {change.level}</span>
                      <span>{dateTime(change.changed_at)}</span>
                      <span>· {change.changed_by_name ?? '—'}</span>
                    </p>
                    <table className="mt-2 w-full text-sm">
                      <tbody>
                        {change.fields.map((field) => (
                          <tr key={field.field}>
                            <td className="w-40 py-0.5 pr-2 text-xs text-slate-500">{FIELD_LABEL[field.field]}</td>
                            <td className="py-0.5 tabular-nums text-slate-500 line-through decoration-slate-300">{show(field, field.before)}</td>
                            <td className="w-6 py-0.5 text-slate-400"><ArrowRight size={13} /></td>
                            <td className="py-0.5 font-medium tabular-nums text-slate-900">{show(field, field.after)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-2 text-xs text-slate-600">
                      <span className="font-medium">Motivo:</span> {change.reason ?? <span className="italic text-slate-400">sin motivo registrado</span>}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}
    </QualityModal>
  );
};
