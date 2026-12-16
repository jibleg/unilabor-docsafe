import { useState, type FormEvent } from 'react';
import { Loader2, Save } from 'lucide-react';
import { getApiErrorMessage } from '../../../api/service';
import { setPrivacyNoticeEnforcement, type PrivacyNotice, type PrivacyNoticeAdminView } from '../../../api/service.api-attendance-privacy';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { primaryButtonClass, secondaryButtonClass } from '../devices/ModalShell';
import { DrawerShell } from '../schedule/DrawerShell';
import { EnforcementFields } from './EnforcementFields';

interface EnforcementDrawerProps {
  open: boolean;
  current: PrivacyNotice;
  onClose: () => void;
  onSaved: (view: PrivacyNoticeAdminView) => void;
}

const EnforcementForm = ({ current, onClose, onSaved, saving, setSaving }: Omit<EnforcementDrawerProps, 'open'> & { saving: boolean; setSaving: (value: boolean) => void }) => {
  const [enforcedFrom, setEnforcedFrom] = useState(current.enforced_from);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      onSaved(await setPrivacyNoticeEnforcement(enforcedFrom));
      notifySuccess('Bloqueo actualizado.');
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo cambiar el bloqueo.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <EnforcementFields value={enforcedFrom} onChange={setEnforcedFrom} />
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="submit" className={primaryButtonClass} disabled={saving || enforcedFrom === current.enforced_from}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Guardar
        </button>
      </div>
    </form>
  );
};

/** Cambia desde cuándo bloquea el aviso vigente, sin publicar otra versión ni volver a pedir firmas. */
export const EnforcementDrawer = ({ open, ...form }: EnforcementDrawerProps) => {
  const [saving, setSaving] = useState(false);
  return (
    <DrawerShell open={open} title="Bloqueo por falta de firma" onClose={form.onClose} busy={saving}>
      <EnforcementForm {...form} saving={saving} setSaving={setSaving} />
    </DrawerShell>
  );
};
