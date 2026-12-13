import { History, Pencil, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  createLimit,
  listLimits,
  updateLimit,
  type AnalyticalCatalogItem,
  type AnalyticalLimit,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError, notifySuccess } from '../../utils/notify';
import { qLabel } from '../quality/ui/qualityStyles';
import { AnalyticalPrimaryButton } from './ui/analyticalUi';
import { aGhostButton, aIconButton, aInput, monthLabel, pct } from './ui/analyticalStyles';
import { MonthField } from '../MonthField';

interface Props {
  branchAnalyteId: number;
  sources: AnalyticalCatalogItem[];
  canManage: boolean;
  onChanged: () => void;
}

interface FormState {
  editingId: number | null;
  source_id: string;
  valid_from: string;
  allowable_cv: string;
  allowable_bias: string;
  allowable_te: string;
  notes: string;
}

const currentMonth = () => new Date().toISOString().slice(0, 7);

const emptyForm = (sources: AnalyticalCatalogItem[]): FormState => ({
  editingId: null,
  source_id: String(sources[0]?.id ?? ''),
  valid_from: currentMonth(),
  allowable_cv: '',
  allowable_bias: '',
  allowable_te: '',
  notes: '',
});

const fromLimit = (limit: AnalyticalLimit): FormState => ({
  editingId: limit.id,
  source_id: String(limit.source_id),
  valid_from: limit.valid_from,
  allowable_cv: limit.allowable_cv?.toString() ?? '',
  allowable_bias: limit.allowable_bias?.toString() ?? '',
  allowable_te: limit.allowable_te.toString(),
  notes: limit.notes ?? '',
});

const toNumber = (value: string): number | null => {
  const parsed = Number(value.replace(',', '.'));
  return value.trim() && Number.isFinite(parsed) ? parsed : null;
};

/**
 * Límites permitidos del analito en la sucursal. Cada uno rige desde un mes;
 * para cambiar de criterio se agrega uno nuevo y el anterior queda de historia.
 */
export const LimitsSection = ({ branchAnalyteId, sources, canManage, onChanged }: Props) => {
  const [limits, setLimits] = useState<AnalyticalLimit[]>([]);
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setLimits(await listLimits(branchAnalyteId));
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron cargar los límites.'));
    }
  }, [branchAnalyteId]);

  useEffect(() => {
    void load();
  }, [load]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  const thisMonth = currentMonth();
  const currentId = limits.find((limit) => limit.valid_from <= thisMonth)?.id;

  const submit = async () => {
    if (!form) return;
    const te = toNumber(form.allowable_te);
    if (!te || te <= 0) return notifyError('Capture el error total permitido.');
    if (!form.source_id) return notifyError('Elija la fuente.');
    const payload = {
      source_id: Number(form.source_id),
      allowable_cv: toNumber(form.allowable_cv),
      allowable_bias: toNumber(form.allowable_bias),
      allowable_te: te,
      notes: form.notes.trim() || null,
    };
    setSaving(true);
    try {
      if (form.editingId) await updateLimit(form.editingId, payload);
      else await createLimit(branchAnalyteId, { ...payload, valid_from: form.valid_from });
      notifySuccess(form.editingId ? 'Límite corregido.' : 'Límite registrado.');
      setForm(null);
      await load();
      onChanged();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar el límite.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <History size={16} className="text-lime-700" /> Límites permitidos
        </h3>
        {canManage && !form && (
          <button type="button" className={aGhostButton} onClick={() => setForm(emptyForm(sources))} disabled={!sources.length}>
            <Plus size={15} /> Nuevo
          </button>
        )}
      </div>

      {form && (
        <div className="space-y-3 rounded-2xl border border-lime-200 bg-lime-50/40 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={qLabel} htmlFor="limit-source">Fuente</label>
              <select id="limit-source" className={aInput} value={form.source_id} onChange={(e) => set('source_id', e.target.value)}>
                {sources.map((source) => (
                  <option key={source.id} value={source.id}>{source.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={qLabel} htmlFor="limit-from">Vigente desde</label>
              <MonthField
                id="limit-from"
                inputClassName={aInput}
                value={form.valid_from}
                disabled={form.editingId !== null}
                onChange={(value) => set('valid_from', value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ['allowable_cv', 'CV permitido %'],
                ['allowable_bias', 'Sesgo permitido %'],
                ['allowable_te', 'ET permitido %'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className={qLabel} htmlFor={`limit-${key}`}>{label}</label>
                <input
                  id={`limit-${key}`}
                  inputMode="decimal"
                  className={`${aInput} tabular-nums`}
                  value={form[key]}
                  onChange={(e) => set(key, e.target.value)}
                  placeholder={key === 'allowable_te' ? 'Obligatorio' : 'Opcional'}
                />
              </div>
            ))}
          </div>
          <div>
            <label className={qLabel} htmlFor="limit-notes">Notas</label>
            <input id="limit-notes" className={aInput} value={form.notes} maxLength={500} onChange={(e) => set('notes', e.target.value)} placeholder="Ej. según ANA-REG-055 rev. 2" />
          </div>
          {form.editingId !== null && (
            <p className="text-xs text-slate-500">Para cambiar de criterio a partir de otro mes, agregue un límite nuevo en lugar de corregir este.</p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className={aGhostButton} onClick={() => setForm(null)} disabled={saving}>Cancelar</button>
            <AnalyticalPrimaryButton onClick={submit} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</AnalyticalPrimaryButton>
          </div>
        </div>
      )}

      {!limits.length ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-800">Sin límites: el analito no podrá evaluarse hasta registrar uno.</p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-100 bg-white/70">
          {limits.map((limit) => {
            const future = limit.valid_from > thisMonth;
            const current = limit.id === currentId;
            return (
              <li key={limit.id} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-slate-800">Desde {monthLabel(limit.valid_from)}</span>
                    {current && <span className="rounded-full bg-lime-100 px-2 py-0.5 text-[11px] font-medium text-lime-800">Vigente</span>}
                    {future && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">Programado</span>}
                    <span className="text-slate-500">{limit.source_name}</span>
                  </div>
                  <p className="mt-0.5 text-xs tabular-nums text-slate-600">
                    CV {pct(limit.allowable_cv)} · Sesgo {pct(limit.allowable_bias)} · ET {pct(limit.allowable_te)}
                  </p>
                  {limit.notes && <p className="mt-0.5 text-xs text-slate-500">{limit.notes}</p>}
                </div>
                {canManage && !form && (
                  <button type="button" className={aIconButton} title="Corregir" aria-label="Corregir" onClick={() => setForm(fromLimit(limit))}>
                    <Pencil size={15} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
