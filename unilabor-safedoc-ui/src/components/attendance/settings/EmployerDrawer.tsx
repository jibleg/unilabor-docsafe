import { useState, type FormEvent } from 'react';
import { Loader2, Save } from 'lucide-react';
import { getApiErrorMessage } from '../../../api/service';
import { PERSON_TYPE_LABEL, saveEmployer, type Employer, type PersonType } from '../../../api/service.api-attendance-employers';
import { notifySuccess } from '../../../utils/notify';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../devices/ModalShell';
import { DrawerShell } from '../schedule/DrawerShell';
import { Toggle } from '../shared/Toggle';

interface EmployerDrawerProps {
  open: boolean;
  employer: Employer | null;
  onClose: () => void;
  onSaved: () => void;
}

const fieldClass = `${inputClass} h-[42px]`;

const EmployerForm = ({ employer, onClose, onSaved, saving, setSaving }: Omit<EmployerDrawerProps, 'open'> & { saving: boolean; setSaving: (value: boolean) => void }) => {
  const [personType, setPersonType] = useState<PersonType>(employer?.person_type ?? 'company');
  const [legalName, setLegalName] = useState(employer?.legal_name ?? '');
  const [taxId, setTaxId] = useState(employer?.tax_id ?? '');
  const [registration, setRegistration] = useState(employer?.employer_registration ?? '');
  const [isActive, setIsActive] = useState(employer?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);
  const taxIdLength = personType === 'individual' ? 13 : 12;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (legalName.trim().length < 3) return setError('Escribe el nombre o razón social.');
    if (taxId.trim().length !== taxIdLength) return setError(`El RFC de una ${PERSON_TYPE_LABEL[personType].toLowerCase()} lleva ${taxIdLength} caracteres.`);
    setError(null);
    setSaving(true);
    try {
      await saveEmployer(employer?.id ?? null, {
        person_type: personType,
        legal_name: legalName.trim(),
        tax_id: taxId.trim(),
        employer_registration: registration.trim() || null,
        is_active: isActive,
      });
      notifySuccess(employer ? 'Patrón actualizado.' : 'Patrón creado.');
      onSaved();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo guardar el patrón.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <div>
        <label className={labelClass} htmlFor="employer-type">Tipo</label>
        <select id="employer-type" className={fieldClass} value={personType} onChange={(event) => setPersonType(event.target.value as PersonType)}>
          {Object.entries(PERSON_TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div>
        <label className={labelClass} htmlFor="employer-name">{personType === 'individual' ? 'Nombre completo' : 'Razón social'}</label>
        <input id="employer-name" className={fieldClass} value={legalName} maxLength={200} onChange={(event) => setLegalName(event.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="employer-tax-id">RFC</label>
          <input id="employer-tax-id" className={`${fieldClass} font-mono`} value={taxId} maxLength={13} onChange={(event) => setTaxId(event.target.value.toUpperCase())} />
        </div>
        <div>
          <label className={labelClass} htmlFor="employer-registration">Registro patronal</label>
          <input id="employer-registration" className={`${fieldClass} font-mono`} value={registration} maxLength={14} onChange={(event) => setRegistration(event.target.value.toUpperCase())} />
        </div>
      </div>
      {employer ? <Toggle checked={isActive} onChange={setIsActive} label="Activo" /> : null}
      {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="submit" className={primaryButtonClass} disabled={saving}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Guardar
        </button>
      </div>
    </form>
  );
};

export const EmployerDrawer = ({ open, ...form }: EmployerDrawerProps) => {
  const [saving, setSaving] = useState(false);
  return (
    <DrawerShell open={open} title={form.employer ? 'Editar patrón' : 'Nuevo patrón'} onClose={form.onClose} busy={saving}>
      <EmployerForm key={form.employer?.id ?? 'new'} {...form} saving={saving} setSaving={setSaving} />
    </DrawerShell>
  );
};
