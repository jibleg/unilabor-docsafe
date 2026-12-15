import { Building2, X } from 'lucide-react';
import { useState } from 'react';
import { setBranchSettings, type BranchSetting, type BranchSettingChanges, type Candidate, type CatalogIndicator } from '../../../api/service.api-quality-indicators';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { MonthField } from '../../MonthField';
import { SearchableSelect } from '../../SearchableSelect';
import { Toggle } from '../../Toggle';
import { QualityModal } from '../ui/QualityModal';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { qGhostButton, qInput, qLabel } from '../ui/qualityStyles';
import { EYEBROW, branchLabel } from './indicatorFormat';

interface Props {
  branch: { id: number; name: string };
  items: Array<{ indicator: CatalogIndicator; setting: BranchSetting }>;
  candidates: Candidate[];
  onClose: () => void;
  onSaved: () => void;
}

/** Valor común de la selección; undefined si hay varios distintos. */
const common = <T,>(values: T[]): T | undefined => (values.every((value) => value === values[0]) ? values[0] : undefined);

/** Plazo, inicio y responsables de uno o varios indicadores; solo se guarda lo que se cambia. */
export const BranchSettingsModal = ({ branch, items, candidates, onClose, onSaved }: Props) => {
  const settings = items.map(({ setting }) => setting);
  const peopleKeys = settings.map((setting) => setting.responsibles.map((person) => person.user_id).join(','));
  const initial = {
    active: common(settings.map((setting) => setting.is_active)),
    days: common(settings.map((setting) => setting.due_days?.toString() ?? '')),
    start: common(settings.map((setting) => setting.start_month ?? `${new Date().getFullYear()}-01`)),
    people: common(peopleKeys),
  };
  // Al abrir uno que la unidad aún no mide, lo natural es incluirlo.
  const [active, setActive] = useState(settings.every((setting) => !setting.branch_indicator_id) ? true : initial.active);
  const [days, setDays] = useState(initial.days);
  const [start, setStart] = useState(initial.start);
  const [people, setPeople] = useState(initial.people === undefined ? undefined : settings[0]!.responsibles);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const changes: BranchSettingChanges = {};
    if (active !== undefined && active !== initial.active) changes.is_active = active;
    if (days !== undefined && days.trim() !== initial.days) {
      const value = days.trim() ? Number(days) : null;
      if (value !== null && (!Number.isInteger(value) || value < 1 || value > 365)) return notifyError('El plazo va de 1 a 365 días; déjelo vacío para no tener límite.');
      changes.due_days = value;
    }
    if (start && (start !== initial.start || changes.is_active)) changes.start_month = start;
    if (people && people.map((person) => person.user_id).join(',') !== initial.people) changes.responsible_ids = people.map((person) => person.user_id);
    if (!Object.keys(changes).length) return onClose();
    setSaving(true);
    try {
      await setBranchSettings(branch.id, items.map(({ indicator }) => indicator.id), changes);
      notifySuccess('Configuración guardada.');
      onSaved();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar la configuración.'));
    } finally {
      setSaving(false);
    }
  };

  const chosen = people ?? [];
  return (
    <QualityModal
      icon={Building2}
      eyebrow={`${EYEBROW} · ${branchLabel(branch.name)}`}
      title={items.length === 1 ? items[0]!.indicator.name : `${items.length} indicadores`}
      onClose={onClose}
      busy={saving}
      widthClass="max-w-xl"
      heightClass="h-[min(640px,88vh)]"
      footer={
        <>
          <button type="button" className={qGhostButton} onClick={onClose} disabled={saving}>Cancelar</button>
          <QualityPrimaryButton onClick={() => void submit()} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</QualityPrimaryButton>
        </>
      }
    >
      <div className="space-y-5">
        <label className="flex items-center justify-between gap-4 text-sm font-medium text-slate-800">
          <span>
            Se mide en esta unidad
            {active === undefined && <span className="ml-2 text-xs font-normal text-slate-500">Varios valores</span>}
          </span>
          <Toggle module="QUALITY" checked={active ?? false} onChange={setActive} ariaLabel="Se mide en esta unidad" />
        </label>

        <div className="grid items-start gap-4 sm:grid-cols-2">
          <label>
            <span className={qLabel}>Plazo para capturar (días)</span>
            <input
              className={qInput}
              inputMode="numeric"
              placeholder={days === undefined ? 'Varios valores' : 'Sin límite'}
              value={days ?? ''}
              onChange={(event) => setDays(event.target.value)}
            />
            <span className="mt-1 block text-xs text-slate-500">Después de que termina el periodo.</span>
          </label>
          <div>
            <span className={qLabel}>Se mide desde</span>
            <MonthField inputClassName={qInput} value={start ?? ''} placeholder="Varios valores" onChange={(value) => value && setStart(value)} aria-label="Se mide desde" />
          </div>
        </div>

        <div>
          <span className={qLabel}>Responsables de capturar</span>
          <SearchableSelect
            tone="quality"
            value=""
            clearable={false}
            placeholder={people === undefined ? 'Varios: elija para reemplazarlos en todos' : 'Agregar responsable'}
            searchPlaceholder="Buscar por nombre"
            options={candidates
              .filter((candidate) => !chosen.some((person) => person.user_id === candidate.user_id))
              .map((candidate) => ({ value: candidate.user_id, label: candidate.full_name, hint: candidate.email }))}
            onChange={(id) => {
              const person = candidates.find((candidate) => candidate.user_id === id);
              if (person) setPeople([...chosen, person].sort((a, b) => a.full_name.localeCompare(b.full_name, 'es')));
            }}
          />
          {chosen.length > 0 && (
            <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {chosen.map((person) => (
                <li key={person.user_id} className="flex items-center justify-between gap-2 px-3.5 py-2 text-sm text-slate-800">
                  {person.full_name}
                  <button
                    type="button"
                    className="rounded-md p-1 text-slate-500 transition hover:bg-rose-50 hover:text-rose-700"
                    aria-label={`Quitar a ${person.full_name}`}
                    title="Quitar"
                    onClick={() => setPeople(chosen.filter((item) => item.user_id !== person.user_id))}
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-slate-500">
            Aparecen las cuentas con permiso para capturar. Si falta alguien, asígnele el rol «Calidad · Responsable de indicadores» en Administración.
          </p>
        </div>
      </div>
    </QualityModal>
  );
};
