import { Gauge, Target } from 'lucide-react';
import { useState } from 'react';
import {
  createIndicator,
  setIndicatorTarget,
  updateIndicator,
  type CatalogIndicator,
  type IndicatorFields,
} from '../../../api/service.api-quality-indicators';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { MonthField } from '../../MonthField';
import { Toggle } from '../../Toggle';
import { QualityDrawer } from '../ui/QualityDrawer';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { qGhostButton, qInput } from '../ui/qualityStyles';
import { Field } from './IndicatorParts';
import { EYEBROW, FREQUENCY_LABEL, KIND_LABEL, PROCESSES, dayText, monthText, parseAmount, targetText } from './indicatorFormat';

interface Props {
  open: boolean;
  /** null = indicador nuevo. */
  indicator: CatalogIndicator | null;
  nextNumber: number;
  onClose: () => void;
  onSaved: () => void;
}

const emptyFields = (number: number): IndicatorFields => ({
  number,
  name: '',
  process: 'Global',
  objective: '',
  formula: '',
  direction: 'HIGHER',
  frequency: 'MONTHLY',
  kind: 'PERCENT',
  unit: '%',
  responsible_label: '',
  data_source: '',
  capture_notes: '',
  numerator_label: '',
  denominator_label: '',
  default_denominator: null,
  yellow_from: 90,
  allow_progress: false,
  is_active: true,
});

const select = `${qInput} h-[42px] disabled:bg-slate-50 disabled:text-slate-500`;
const Heading = ({ children }: { children: string }) => <h3 className="text-sm font-semibold text-slate-900">{children}</h3>;

type FormProps = Omit<Props, 'open'>;

const IndicatorForm = ({ indicator, nextNumber, onClose, onSaved }: FormProps) => {
  const [fields, setFields] = useState<IndicatorFields>(() => indicator ?? emptyFields(nextNumber));
  const [numbers, setNumbers] = useState({
    number: String(indicator?.number ?? nextNumber),
    yellow: String(indicator?.yellow_from ?? 90),
    denominator: indicator?.default_denominator?.toString() ?? '',
  });
  const [target, setTarget] = useState(indicator?.targets[0]?.target.toString() ?? '');
  const [validFrom, setValidFrom] = useState(indicator?.targets[0]?.valid_from ?? `${new Date().getFullYear()}-01`);
  const [saving, setSaving] = useState(false);
  const locked = indicator?.has_results ?? false;
  const set = <K extends keyof IndicatorFields>(key: K, value: IndicatorFields[K]) => setFields((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    const targetValue = parseAmount(target);
    const yellow = parseAmount(numbers.yellow);
    const number = parseAmount(numbers.number);
    const denominator = numbers.denominator.trim() ? parseAmount(numbers.denominator) : null;
    if (targetValue === null) return notifyError('Escriba la meta con números.');
    if (yellow === null || number === null) return notifyError('Revise el número del indicador y el límite del amarillo.');
    if (numbers.denominator.trim() && denominator === null) return notifyError('El denominador por defecto debe ser un número.');
    const payload: IndicatorFields = { ...fields, number, yellow_from: yellow, default_denominator: denominator };
    setSaving(true);
    try {
      if (!indicator) {
        await createIndicator({ ...payload, target: targetValue, valid_from: validFrom });
      } else {
        await updateIndicator(indicator.id, payload);
        const same = indicator.targets.some((row) => row.valid_from === validFrom && row.target === targetValue);
        if (!same) await setIndicatorTarget(indicator.id, targetValue, validFrom);
      }
      notifySuccess(indicator ? 'Indicador guardado.' : 'Indicador creado. Agréguelo a las unidades en «Por unidad».');
      onSaved();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar el indicador.'));
    } finally {
      setSaving(false);
    }
  };

  const text = (key: 'name' | 'objective' | 'formula' | 'responsible_label' | 'data_source' | 'numerator_label', label: string) => (
    <Field label={label}>
      <input className={qInput} value={fields[key]} onChange={(event) => set(key, event.target.value)} />
    </Field>
  );

  return (
    <form
      id="indicator-form"
      className="space-y-7"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving) void submit();
      }}
    >
      <section className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[90px_minmax(0,1fr)]">
          <Field label="Número">
            <input className={qInput} inputMode="numeric" value={numbers.number} onChange={(event) => setNumbers({ ...numbers, number: event.target.value })} />
          </Field>
          {text('name', 'Nombre')}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Proceso">
            <select className={select} value={fields.process} onChange={(event) => set('process', event.target.value)}>
              {PROCESSES.map((process) => <option key={process}>{process}</option>)}
            </select>
          </Field>
          {text('responsible_label', 'Responsable del seguimiento')}
        </div>
        {text('objective', 'Objetivo de calidad')}
      </section>

      <section className="space-y-4">
        <Heading>Meta y semáforo</Heading>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={`Meta${fields.unit ? ` (${fields.unit})` : ''}`}>
            <input className={qInput} inputMode="decimal" value={target} onChange={(event) => setTarget(event.target.value)} />
          </Field>
          <Field label="Aplica desde">
            <MonthField inputClassName={qInput} value={validFrom} onChange={(value) => value && setValidFrom(value)} aria-label="La meta aplica desde" />
          </Field>
          <Field label="Amarillo desde (%)">
            <input className={qInput} inputMode="decimal" value={numbers.yellow} onChange={(event) => setNumbers({ ...numbers, yellow: event.target.value })} />
          </Field>
        </div>
        <p className="text-xs text-slate-500">
          Para cambiar la meta sin alterar los periodos anteriores, elija el mes desde el que aplica. Debajo del {numbers.yellow || '—'} % de cumplimiento, el semáforo es rojo.
        </p>
        {indicator && (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {indicator.targets.map((row) => (
              <li key={row.valid_from} className="flex flex-wrap items-center gap-x-3 px-3.5 py-2 text-sm">
                <Target size={14} className="text-teal-700" aria-hidden />
                <span className="font-semibold tabular-nums text-slate-800">{targetText(indicator, row.target)}</span>
                <span className="text-slate-600">desde {monthText(row.valid_from)}</span>
                {row.updated_by_name && <span className="ml-auto text-xs text-slate-500">{row.updated_by_name} · {dayText(row.updated_at)}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        <Heading>Cálculo</Heading>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Periodicidad">
            <select className={select} disabled={locked} value={fields.frequency} onChange={(event) => set('frequency', event.target.value as IndicatorFields['frequency'])}>
              {Object.entries(FREQUENCY_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Sentido de la meta">
            <select className={select} disabled={locked} value={fields.direction} onChange={(event) => set('direction', event.target.value as IndicatorFields['direction'])}>
              <option value="HIGHER">Mayor es mejor</option>
              <option value="LOWER">Menor es mejor</option>
            </select>
          </Field>
          <Field label="Tipo de resultado">
            <select
              className={select}
              disabled={locked}
              value={fields.kind}
              onChange={(event) => {
                const kind = event.target.value as IndicatorFields['kind'];
                setFields((current) => ({ ...current, kind, unit: kind === 'PERCENT' ? '%' : current.unit === '%' ? '' : current.unit }));
              }}
            >
              {Object.entries(KIND_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Unidad">
            <input className={`${qInput} disabled:bg-slate-50 disabled:text-slate-500`} disabled={fields.kind === 'PERCENT'} value={fields.unit} onChange={(event) => set('unit', event.target.value)} />
          </Field>
        </div>
        {locked && <p className="text-xs text-slate-500">Ya tiene resultados: la periodicidad, el sentido y el tipo no se pueden cambiar.</p>}
        {text('formula', 'Fórmula de cálculo')}
        {text('numerator_label', 'Qué va en el numerador')}
        {fields.kind !== 'COUNT' && (
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_150px]">
            <Field label="Qué va en el denominador">
              <input className={qInput} value={fields.denominator_label ?? ''} onChange={(event) => set('denominator_label', event.target.value)} />
            </Field>
            <Field label="Valor por defecto">
              <input className={qInput} inputMode="numeric" placeholder="Ninguno" value={numbers.denominator} onChange={(event) => setNumbers({ ...numbers, denominator: event.target.value })} />
            </Field>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <Heading>Captura</Heading>
        {text('data_source', 'Fuente de los datos')}
        <Field label="Cómo se captura">
          <textarea className={`${qInput} min-h-[84px]`} value={fields.capture_notes} onChange={(event) => set('capture_notes', event.target.value)} />
        </Field>
        <div className="space-y-3 text-sm text-slate-700">
          <label className="flex items-center justify-between gap-4">
            Registrar el avance antes de que termine el periodo
            <Toggle module="QUALITY" checked={fields.allow_progress} onChange={(value) => set('allow_progress', value)} ariaLabel="Registrar el avance" />
          </label>
          <label className="flex items-center justify-between gap-4">
            Indicador activo
            <Toggle module="QUALITY" checked={fields.is_active} onChange={(value) => set('is_active', value)} ariaLabel="Indicador activo" />
          </label>
        </div>
      </section>

      <div className="sticky -bottom-5 -mx-6 -mb-5 flex justify-end gap-2 border-t border-slate-100 bg-white px-6 py-3.5">
        <button type="button" className={qGhostButton} onClick={onClose} disabled={saving}>Cancelar</button>
        <QualityPrimaryButton type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</QualityPrimaryButton>
      </div>
    </form>
  );
};

/** Ficha editable de un indicador: datos, meta con vigencia, cálculo y captura. */
export const IndicatorDrawer = ({ open, ...props }: Props) => (
  <QualityDrawer
    open={open}
    icon={Gauge}
    eyebrow={EYEBROW}
    title={props.indicator ? props.indicator.name : 'Nuevo indicador'}
    onClose={props.onClose}
    widthClass="max-w-2xl"
  >
    <IndicatorForm {...props} />
  </QualityDrawer>
);
