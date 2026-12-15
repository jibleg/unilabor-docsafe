import { LockOpen } from 'lucide-react';
import { useState } from 'react';
import { openIndicatorUnlock, type CaptureItem } from '../../../api/service.api-quality-indicators';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { todayIsoDate } from '../../../utils/dateInput';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { DateField } from '../../DateField';
import { QualityModal } from '../ui/QualityModal';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { QUALITY, qGhostButton, qInput, qLabel } from '../ui/qualityStyles';
import { Field } from './IndicatorParts';
import { EYEBROW, periodLabel } from './indicatorFormat';

interface Props {
  item: CaptureItem;
  period: string;
  onClose: () => void;
  onOpened: () => void;
}

/** El administrador del sistema autoriza capturar o corregir un periodo vencido, con motivo y fecha límite. */
export const UnlockModal = ({ item, period, onClose, onOpened }: Props) => {
  const [date, setDate] = useState(todayIsoDate);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (reason.trim().length < 10) return notifyError('Explique el motivo (al menos 10 caracteres).');
    setSaving(true);
    try {
      await openIndicatorUnlock({ branch_indicator_id: item.branch_indicator_id, period, close_date: date, reason: reason.trim() });
      notifySuccess('Captura autorizada.');
      onOpened();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo autorizar la captura.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <QualityModal
      icon={LockOpen}
      eyebrow={EYEBROW}
      title="Autorizar captura fuera de plazo"
      subtitle={`${item.name} · ${periodLabel(item.frequency, period)}`}
      onClose={onClose}
      busy={saving}
      heightClass="h-[min(500px,88vh)]"
      footer={
        <>
          <button type="button" className={qGhostButton} onClick={onClose} disabled={saving}>Cancelar</button>
          <QualityPrimaryButton onClick={() => void submit()} disabled={saving}>{saving ? 'Autorizando…' : 'Autorizar'}</QualityPrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <span className={qLabel}>Hasta el día</span>
          <DateField required accent={QUALITY} min={todayIsoDate()} value={date} onChange={setDate} aria-label="Autorizado hasta el día" inputClassName={qInput} />
        </div>
        <Field label="Motivo">
          <textarea className={`${qInput} min-h-[84px]`} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
      </div>
    </QualityModal>
  );
};
