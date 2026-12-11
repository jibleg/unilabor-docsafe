import { FlaskConical } from 'lucide-react';
import { useState } from 'react';
import {
  createAnalyte,
  updateAnalyte,
  type Analyte,
  type AnalyticalCatalogItem,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError, notifySuccess } from '../../utils/notify';
import { QualityDrawer } from '../quality/ui/QualityDrawer';
import { qLabel } from '../quality/ui/qualityStyles';
import { AnalyticalPrimaryButton } from './ui/analyticalUi';
import { ANALYTICAL, EYEBROW, aGhostButton, aInput } from './ui/analyticalStyles';

interface Props {
  open: boolean;
  analyte: Analyte | null;
  areas: AnalyticalCatalogItem[];
  onClose: () => void;
  onSaved: () => void;
}

interface FormState {
  name: string;
  area_id: string;
  measurement_unit: string;
  level_count: '2' | '3';
  notes: string;
}

const toForm = (analyte: Analyte | null, areas: AnalyticalCatalogItem[]): FormState => ({
  name: analyte?.name ?? '',
  area_id: String(analyte?.area_id ?? areas[0]?.id ?? ''),
  measurement_unit: analyte?.measurement_unit ?? '',
  level_count: analyte?.level_count === 3 ? '3' : '2',
  notes: analyte?.notes ?? '',
});

/** Alta y edición de un analito del catálogo general. */
export const AnalyteFormDrawer = ({ open, analyte, areas, onClose, onSaved }: Props) => {
  const [form, setForm] = useState<FormState>(() => toForm(analyte, areas));
  const [openedFor, setOpenedFor] = useState<{ open: boolean; id: number | null }>({ open, id: analyte?.id ?? null });
  const [saving, setSaving] = useState(false);

  // Reinicia el formulario en cada apertura (sin efecto).
  if (openedFor.open !== open || openedFor.id !== (analyte?.id ?? null)) {
    setOpenedFor({ open, id: analyte?.id ?? null });
    if (open) setForm(toForm(analyte, areas));
  }

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const submit = async () => {
    if (form.name.trim().length < 2) return notifyError('Escriba el nombre del analito.');
    if (!form.area_id) return notifyError('Elija el área.');
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        area_id: Number(form.area_id),
        measurement_unit: form.measurement_unit.trim() || null,
        level_count: Number(form.level_count) as 2 | 3,
        notes: form.notes.trim() || null,
      };
      if (analyte) await updateAnalyte(analyte.id, payload);
      else await createAnalyte(payload);
      notifySuccess(analyte ? 'Analito actualizado.' : 'Analito creado.');
      onSaved();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar el analito.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <QualityDrawer
      open={open}
      icon={FlaskConical}
      eyebrow={EYEBROW}
      accent={ANALYTICAL}
      title={analyte ? 'Editar analito' : 'Nuevo analito'}
      subtitle={analyte ? analyte.name : 'Catálogo general; después se asigna a cada sucursal.'}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <button type="button" className={aGhostButton} onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <AnalyticalPrimaryButton onClick={submit} disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </AnalyticalPrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className={qLabel} htmlFor="analyte-name">Nombre</label>
          <input id="analyte-name" className={aInput} value={form.name} maxLength={120} onChange={(e) => set('name', e.target.value)} placeholder="Ej. Glucosa" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={qLabel} htmlFor="analyte-area">Área</label>
            <select id="analyte-area" className={aInput} value={form.area_id} onChange={(e) => set('area_id', e.target.value)}>
              {areas.map((area) => (
                <option key={area.id} value={area.id}>{area.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={qLabel} htmlFor="analyte-unit">Unidad</label>
            <input id="analyte-unit" className={aInput} value={form.measurement_unit} maxLength={30} onChange={(e) => set('measurement_unit', e.target.value)} placeholder="mg/dL" />
          </div>
        </div>
        <div>
          <span className={qLabel}>Niveles de control</span>
          <div className="flex gap-2">
            {(['2', '3'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={form.level_count === value}
                onClick={() => set('level_count', value)}
                className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                  form.level_count === value ? 'border-lime-600 bg-lime-50 text-lime-800' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                {value} niveles
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className={qLabel} htmlFor="analyte-notes">Notas</label>
          <textarea id="analyte-notes" className={`${aInput} min-h-[84px]`} value={form.notes} maxLength={500} onChange={(e) => set('notes', e.target.value)} />
        </div>
      </div>
    </QualityDrawer>
  );
};
