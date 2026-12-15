import { History, LockOpen, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { saveIndicatorResult, type CaptureItem, type PeriodItem } from '../../../api/service.api-quality-indicators';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { qGhostButton, qInput } from '../ui/qualityStyles';
import { Field, LightDot } from './IndicatorParts';
import { LIGHTS, amountsError, dayText, instantText, parseAmount, periodLabel, previewLight, previewValue, targetText, valueText } from './indicatorFormat';

interface Props {
  item: CaptureItem;
  period: PeriodItem;
  canUnlock: boolean;
  onSaved: (item: CaptureItem) => void;
  onDirtyChange: (dirty: boolean) => void;
  onHistory: () => void;
  onUnlock: () => void;
  onEndUnlock: () => void;
}

/** Por qué no se puede capturar; null si sí se puede. */
const blockedReason = (item: CaptureItem, period: PeriodItem): string | null => {
  if (period.state === 'FUTURE') return 'El periodo aún no termina; se captura al cerrar.';
  if (period.state === 'BEFORE_START') return 'El indicador todavía no se medía en esta unidad.';
  if (period.state === 'CLOSED') return `El plazo venció el ${dayText(period.due_date!)}. El administrador del sistema puede autorizar la captura.`;
  if (!item.can_capture) return 'Solo lo captura su responsable.';
  return null;
};

const dueText = (period: PeriodItem) => {
  if (period.unlock) return `Autorizado fuera de plazo hasta el ${dayText(period.unlock.closes_at)}`;
  if (period.in_progress) return 'En curso: se registra el avance';
  return period.due_date && period.state === 'OPEN' ? `Se captura hasta el ${dayText(period.due_date)}` : null;
};

/** Numerador, denominador y observación de un periodo, con el resultado al momento. Montar con `key` por periodo y versión. */
export const PeriodForm = ({ item, period, canUnlock, onSaved, onDirtyChange, onHistory, onUnlock, onEndUnlock }: Props) => {
  const saved = period.result;
  const initial = {
    numerator: saved?.numerator.toString() ?? '',
    denominator: (saved ? saved.denominator : item.default_denominator)?.toString() ?? '',
    notes: saved?.notes ?? '',
  };
  const [form, setForm] = useState(initial);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const blocked = blockedReason(item, period);
  const hasDenominator = item.kind !== 'COUNT';
  const numerator = parseAmount(form.numerator);
  const denominator = hasDenominator ? parseAmount(form.denominator) : null;
  const dirty = form.numerator !== initial.numerator || form.denominator !== initial.denominator || form.notes !== initial.notes;
  const problem = amountsError(item, numerator, denominator);
  const value = problem ? null : previewValue(item.kind, item.direction, numerator!, denominator);
  const light = problem ? null : previewLight(item.direction, value, period.target, item.yellow_from);
  // Actualizar el avance de un periodo en curso no es corregir.
  const needsReason = saved !== null && !period.in_progress;
  const due = dueText(period);

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  const submit = async () => {
    if (problem) return notifyError(problem);
    if (needsReason && !reason.trim()) return notifyError('Indique el motivo de la corrección; queda en el historial.');
    setSaving(true);
    try {
      const next = await saveIndicatorResult({
        branch_indicator_id: item.branch_indicator_id,
        period: period.period,
        numerator: numerator!,
        denominator,
        notes: form.notes.trim() || null,
        reason: reason.trim() || null,
        version: saved?.version ?? null,
      });
      notifySuccess(`${periodLabel(item.frequency, period.period)}: guardado.`);
      onSaved(next);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar la captura.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving && dirty && !blocked) void submit();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 className="text-base font-semibold text-slate-900">{periodLabel(item.frequency, period.period)}</h3>
        <div className="flex items-center gap-2 text-xs text-slate-600">
          {due && <span className={period.unlock ? 'font-medium text-sky-800' : ''} title={period.unlock?.reason}>{due}</span>}
          {period.unlock && canUnlock && (
            <button type="button" className="font-semibold text-sky-800 hover:underline" onClick={onEndUnlock}>Terminar</button>
          )}
        </div>
      </div>

      <div className={`grid items-end gap-4 ${hasDenominator ? 'sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_220px]' : 'sm:grid-cols-[minmax(0,1fr)_220px]'}`}>
        <Field label={item.numerator_label}>
          <input
            className={`${qInput} tabular-nums disabled:bg-slate-50 disabled:text-slate-600`}
            inputMode="decimal"
            autoComplete="off"
            disabled={blocked !== null}
            value={form.numerator}
            onChange={(event) => setForm({ ...form, numerator: event.target.value })}
          />
        </Field>
        {hasDenominator && (
          <Field label={item.denominator_label ?? 'Denominador'}>
            <input
              className={`${qInput} tabular-nums disabled:bg-slate-50 disabled:text-slate-600`}
              inputMode="numeric"
              autoComplete="off"
              disabled={blocked !== null}
              value={form.denominator}
              onChange={(event) => setForm({ ...form, denominator: event.target.value })}
            />
          </Field>
        )}
        <div className={hasDenominator ? 'sm:col-span-2 xl:col-span-1' : ''}>
          <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Resultado · meta {targetText(item, period.target)}</span>
          <output className={`flex h-[42px] items-center gap-2 rounded-xl px-3.5 text-sm ${light ? LIGHTS[light].chip : 'bg-slate-100 text-slate-600'}`}>
            <LightDot light={light} />
            <span className="text-base font-semibold tabular-nums">{problem ? '—' : valueText(item.kind, item.unit, value)}</span>
            {light && <span className="truncate text-xs">{LIGHTS[light].label}</span>}
          </output>
        </div>
      </div>
      {problem && form.numerator.trim() && (!hasDenominator || form.denominator.trim()) && <p className="text-sm text-rose-700" role="alert">{problem}</p>}

      <Field label="Observación (opcional)">
        <textarea
          className={`${qInput} min-h-[68px] disabled:bg-slate-50 disabled:text-slate-600`}
          maxLength={2000}
          disabled={blocked !== null}
          value={form.notes}
          onChange={(event) => setForm({ ...form, notes: event.target.value })}
        />
      </Field>

      {blocked && <p className="text-sm text-slate-700">{blocked}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {saved && (
          <button type="button" className={`${qGhostButton} h-[42px]`} onClick={onHistory} title={`Última captura: ${saved.updated_by_name ?? '—'}, ${instantText(saved.updated_at)}`}>
            <History size={16} /> Historial{saved.version > 1 && ` (${saved.version})`}
          </button>
        )}
        {period.state === 'CLOSED' && canUnlock && (
          <button type="button" className={`${qGhostButton} h-[42px]`} onClick={onUnlock}><LockOpen size={16} /> Autorizar captura</button>
        )}
        {!blocked && (
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
            {needsReason && dirty && (
              <input
                className={`${qInput} min-w-[200px] max-w-sm flex-1`}
                placeholder="Motivo de la corrección"
                aria-label="Motivo de la corrección"
                required
                maxLength={500}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
            <QualityPrimaryButton type="submit" className="h-[42px]" disabled={saving || !dirty}>
              <Save size={16} /> {saving ? 'Guardando…' : 'Guardar'}
            </QualityPrimaryButton>
          </div>
        )}
      </div>
    </form>
  );
};
