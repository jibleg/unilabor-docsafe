import { LockOpen } from 'lucide-react';
import { useState } from 'react';
import { openCaptureExtension } from '../../../api/service.api-analytical-windows';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { todayIsoDate } from '../../../utils/dateInput';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { DateField } from '../../DateField';
import { QualityModal } from '../../quality/ui/QualityModal';
import { qLabel } from '../../quality/ui/qualityStyles';
import { ANALYTICAL, EYEBROW, MODAL_HEIGHT_FORM, aGhostButton, aInput, monthLabel } from '../ui/analyticalStyles';
import { AnalyticalPrimaryButton } from '../ui/analyticalUi';

interface Props {
  items: Array<{ branch_analyte_id: number; analyte_name: string }>;
  /** AAAA-MM; mes evaluado que se abre. */
  month: string;
  onClose: () => void;
  onOpened: () => void;
}

/** Apertura extraordinaria: deja capturar fuera del periodo hasta la fecha límite, con motivo. */
export const ExtensionModal = ({ items, month, onClose, onOpened }: Props) => {
  const [date, setDate] = useState(todayIsoDate);
  const [time, setTime] = useState('23:59');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!date || !time) return notifyError('Indique hasta cuándo queda abierta la captura.');
    if (reason.trim().length < 10) return notifyError('Explique el motivo (al menos 10 caracteres).');
    setSaving(true);
    try {
      await openCaptureExtension({
        branch_analyte_ids: items.map((item) => item.branch_analyte_id),
        month,
        close_date: date,
        close_time: time,
        reason: reason.trim(),
      });
      notifySuccess(`Captura de ${monthLabel(month)} abierta de forma extraordinaria.`);
      onOpened();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo abrir la captura.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <QualityModal
      icon={LockOpen}
      eyebrow={EYEBROW}
      accent={ANALYTICAL}
      title="Apertura extraordinaria"
      subtitle={`${items.length === 1 ? items[0]!.analyte_name : `${items.length} analitos`} · ${monthLabel(month)}`}
      onClose={onClose}
      busy={saving}
      widthClass="max-w-lg"
      heightClass={MODAL_HEIGHT_FORM}
      footer={
        <>
          <button type="button" className={aGhostButton} onClick={onClose} disabled={saving}>Cancelar</button>
          <AnalyticalPrimaryButton onClick={() => void submit()} disabled={saving}>{saving ? 'Abriendo…' : 'Abrir captura'}</AnalyticalPrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className={qLabel}>Abierta hasta</span>
            <DateField value={date} onChange={setDate} min={todayIsoDate()} required aria-label="Abierta hasta" inputClassName={aInput} />
          </div>
          <label>
            <span className={qLabel}>Hora</span>
            <input type="time" className={aInput} value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
        <label className="block">
          <span className={qLabel}>Motivo</span>
          <textarea
            className={`${aInput} min-h-[80px]`}
            placeholder="Por qué se captura fuera del periodo"
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
      </div>
    </QualityModal>
  );
};
