import { Ban, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { voidNoData, type NoDataRecord } from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError, notifySuccess } from '../../utils/notify';
import { QualityModal } from '../quality/ui/QualityModal';
import { AnalyticalPrimaryButton } from './ui/analyticalUi';
import { ANALYTICAL, EYEBROW, MODAL_HEIGHT_SMALL, aGhostButton, aInput, monthLabel } from './ui/analyticalStyles';

const dateText = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { dateStyle: 'medium' });

interface NoticeProps {
  record: NoDataRecord;
  analyteName: string;
  /** AAAA-MM */
  month: string;
  /** Se puede anular (el registro del mes no está en firma ni cerrado). */
  canVoid: boolean;
  onVoided: () => void;
}

/** Mes registrado sin datos: motivo, explicación, equipo y quién lo registró; se puede anular para capturar. */
export const NoDataNotice = ({ record, analyteName, month, canVoid, onVoided }: NoticeProps) => {
  const [voiding, setVoiding] = useState(false);
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-sky-100 bg-sky-50/60 px-4 py-3">
      <div className="min-w-0 space-y-1">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-900">
          <Ban size={15} /> Sin datos · {record.reason_label}
        </p>
        <p className="whitespace-pre-line text-sm text-slate-700">{record.explanation}</p>
        <p className="text-xs text-slate-500">
          {record.asset_label ? `Equipo: ${record.asset_label} · ` : ''}
          Registró {record.recorded_by_name ?? '—'} el {dateText(record.recorded_at)}
        </p>
      </div>
      {canVoid && (
        <button type="button" className={aGhostButton} onClick={() => setVoiding(true)} title="Anular la justificación para capturar el mes">
          <Undo2 size={15} /> Anular
        </button>
      )}
      {voiding && (
        <VoidNoDataModal
          record={record}
          analyteName={analyteName}
          month={month}
          onClose={() => setVoiding(false)}
          onVoided={() => {
            setVoiding(false);
            onVoided();
          }}
        />
      )}
    </div>
  );
};

interface VoidProps {
  record: NoDataRecord;
  analyteName: string;
  month: string;
  onClose: () => void;
  onVoided: () => void;
}

/** Anula la justificación con motivo; queda en la base (no se borra). */
const VoidNoDataModal = ({ record, analyteName, month, onClose, onVoided }: VoidProps) => {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (reason.trim().length < 5) return notifyError('Indique por qué se anula (al menos 5 caracteres).');
    setSaving(true);
    try {
      await voidNoData(record.id, reason.trim());
      notifySuccess(`${analyteName}: justificación anulada; ya puede capturar ${monthLabel(month)}.`);
      onVoided();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo anular la justificación.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <QualityModal
      icon={Undo2}
      eyebrow={EYEBROW}
      accent={ANALYTICAL}
      title="Anular «sin datos»"
      subtitle={`${analyteName} · ${monthLabel(month)}`}
      onClose={onClose}
      busy={saving}
      widthClass="max-w-lg"
      heightClass={MODAL_HEIGHT_SMALL}
      footer={
        <>
          <button type="button" className={aGhostButton} onClick={onClose} disabled={saving}>Cancelar</button>
          <AnalyticalPrimaryButton onClick={submit} disabled={saving}>{saving ? 'Anulando…' : 'Anular'}</AnalyticalPrimaryButton>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          La justificación no se borra: queda anulada con su motivo. Después podrá capturar el mes.
        </p>
        <textarea
          className={`${aInput} min-h-[88px]`}
          placeholder="Motivo de la anulación (por ejemplo: se obtuvieron los datos del control)"
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
          autoFocus
        />
      </div>
    </QualityModal>
  );
};
