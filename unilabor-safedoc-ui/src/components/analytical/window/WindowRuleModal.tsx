import { CalendarClock } from 'lucide-react';
import { useState } from 'react';
import { setCaptureWindows, type CaptureWindowItem, type ScheduleMode, type WindowRule } from '../../../api/service.api-analytical-windows';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { confirmAction } from '../../../utils/confirm';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { QualityModal } from '../../quality/ui/QualityModal';
import { QualitySegmented } from '../../quality/ui/QualitySegmented';
import { qLabel } from '../../quality/ui/qualityStyles';
import { ANALYTICAL, EYEBROW, aGhostButton, aInput, monthLabel } from '../ui/analyticalStyles';
import { AnalyticalPrimaryButton } from '../ui/analyticalUi';
import { captureMonthOf, ruleError } from './windowFormat';

interface Props {
  items: CaptureWindowItem[];
  branchName: string;
  /** AAAA-MM; mes evaluado que se usa de ejemplo. */
  month: string;
  onClose: () => void;
  onSaved: () => void;
}

const DEFAULT_RULE: WindowRule = { schedule_mode: 'CONTINUOUS', open_day: 5, open_time: '09:00', close_day: 10, close_time: '15:00' };

/** Define o quita el periodo mensual de captura de uno o varios analitos. */
export const WindowRuleModal = ({ items, branchName, month, onClose, onSaved }: Props) => {
  const initial = items.find((item) => item.rule)?.rule ?? DEFAULT_RULE;
  const [mode, setMode] = useState<ScheduleMode>(initial.schedule_mode);
  const [openDay, setOpenDay] = useState(String(initial.open_day));
  const [openTime, setOpenTime] = useState(initial.open_time);
  const [closeDay, setCloseDay] = useState(String(initial.close_day));
  const [closeTime, setCloseTime] = useState(initial.close_time);
  const [saving, setSaving] = useState(false);

  const rule: WindowRule = {
    schedule_mode: mode,
    open_day: Number(openDay),
    open_time: openTime,
    close_day: Number(closeDay),
    close_time: closeTime,
  };
  const problem = ruleError(rule);
  const captureMonth = monthLabel(captureMonthOf(month));
  const single = items.length === 1 ? items[0]! : null;

  const save = async (window: WindowRule | null) => {
    setSaving(true);
    try {
      await setCaptureWindows(items.map((item) => item.branch_analyte_id), window);
      notifySuccess(window ? 'Periodo de captura guardado.' : 'Periodo quitado: la captura queda sin límite de fechas.');
      onSaved();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar el periodo de captura.'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (
      await confirmAction(
        'Quitar el periodo de captura',
        `${single ? single.analyte_name : `${items.length} analitos`}: se podrá capturar en cualquier fecha.`,
        'Quitar periodo',
      )
    ) {
      await save(null);
    }
  };

  return (
    <QualityModal
      icon={CalendarClock}
      eyebrow={EYEBROW}
      accent={ANALYTICAL}
      title="Periodo de captura"
      subtitle={`${single ? single.analyte_name : `${items.length} analitos`} · ${branchName}`}
      onClose={onClose}
      busy={saving}
      widthClass="max-w-2xl"
      heightClass="h-[min(620px,92vh)] sm:h-[min(500px,92vh)]"
      footer={
        <>
          {items.some((item) => item.rule) && (
            <button type="button" className={`${aGhostButton} mr-auto`} onClick={() => void remove()} disabled={saving}>Quitar periodo</button>
          )}
          <button type="button" className={aGhostButton} onClick={onClose} disabled={saving}>Cancelar</button>
          <AnalyticalPrimaryButton onClick={() => void save(rule)} disabled={saving || problem !== null}>
            {saving ? 'Guardando…' : 'Guardar'}
          </AnalyticalPrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <span className={qLabel}>Horario</span>
          <div className="inline-flex">
            <QualitySegmented
              accent={ANALYTICAL}
              size="field"
              ariaLabel="Horario"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'CONTINUOUS', label: 'Continuo' },
                { value: 'DAILY', label: 'Diario' },
              ]}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label>
            <span className={qLabel}>Día de apertura</span>
            <input type="number" min={1} max={28} className={aInput} value={openDay} onChange={(e) => setOpenDay(e.target.value)} />
          </label>
          <label>
            <span className={qLabel}>Hora de apertura</span>
            <input type="time" className={aInput} value={openTime} onChange={(e) => setOpenTime(e.target.value)} />
          </label>
          <label>
            <span className={qLabel}>Día de cierre</span>
            <input type="number" min={1} max={28} className={aInput} value={closeDay} onChange={(e) => setCloseDay(e.target.value)} />
          </label>
          <label>
            <span className={qLabel}>Hora de cierre</span>
            <input type="time" className={aInput} value={closeTime} onChange={(e) => setCloseTime(e.target.value)} />
          </label>
        </div>
        {problem ? (
          <p className="text-sm text-rose-700">{problem}</p>
        ) : (
          <p className="text-sm text-slate-600">
            {mode === 'CONTINUOUS' ? (
              <>
                Abierta sin interrupción, noches incluidas. Por ejemplo, {monthLabel(month)} se captura del{' '}
                <strong className="font-semibold text-slate-800">{rule.open_day} {captureMonth}, {rule.open_time}</strong> al{' '}
                <strong className="font-semibold text-slate-800">{rule.close_day} {captureMonth}, {rule.close_time}</strong>.
              </>
            ) : (
              <>
                Solo entre esas horas cada día. Por ejemplo, {monthLabel(month)} se captura del{' '}
                <strong className="font-semibold text-slate-800">{rule.open_day} al {rule.close_day} {captureMonth}</strong>, de{' '}
                <strong className="font-semibold text-slate-800">{rule.open_time} a {rule.close_time}</strong>.
              </>
            )}
          </p>
        )}
      </div>
    </QualityModal>
  );
};
