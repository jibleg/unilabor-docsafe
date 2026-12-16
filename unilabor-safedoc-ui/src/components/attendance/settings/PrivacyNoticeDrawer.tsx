import { useState, type FormEvent } from 'react';
import { Loader2, Send } from 'lucide-react';
import { getApiErrorMessage } from '../../../api/service';
import { publishPrivacyNotice, type PrivacyNotice, type PrivacyNoticeAdminView } from '../../../api/service.api-attendance-privacy';
import { confirmAction } from '../../../utils/confirm';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../devices/ModalShell';
import { DrawerShell } from '../schedule/DrawerShell';
import { formatDate, todayIso } from '../shared/format';
import { EnforcementFields } from './EnforcementFields';
import { suggestedEnforcement } from './settingsHelpers';

interface PrivacyNoticeDrawerProps {
  open: boolean;
  current: PrivacyNotice | null;
  onClose: () => void;
  onPublished: (view: PrivacyNoticeAdminView) => void;
}

const effectOf = (enforcedFrom: string | null): string => {
  if (!enforcedFrom) return 'Se pedirá la firma a todos, sin bloquear las solicitudes de vacaciones.';
  return enforcedFrom <= todayIso()
    ? 'Desde este momento nadie podrá solicitar vacaciones hasta firmarlo.'
    : `Se pedirá la firma a todos. Desde el ${formatDate(enforcedFrom)}, nadie podrá solicitar vacaciones hasta firmarlo.`;
};

const PublishForm = ({ current, onClose, onPublished, saving, setSaving }: Omit<PrivacyNoticeDrawerProps, 'open'> & { saving: boolean; setSaving: (value: boolean) => void }) => {
  const [title, setTitle] = useState(current?.title ?? 'Aviso de privacidad');
  const [body, setBody] = useState(current?.body ?? '');
  const [enforcedFrom, setEnforcedFrom] = useState<string | null>(suggestedEnforcement);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (title.trim().length < 5) return setError('Escribe el título (mínimo 5 caracteres).');
    if (body.trim().length < 100) return setError('Escribe el texto completo del aviso (mínimo 100 caracteres).');
    setError(null);
    const ok = await confirmAction(
      'Publicar aviso',
      `${effectOf(enforcedFrom)}${current ? ' También firmarán de nuevo quienes ya firmaron la versión anterior.' : ''} El texto publicado no se puede editar.`,
      'Publicar',
    );
    if (!ok) return;
    setSaving(true);
    try {
      onPublished(await publishPrivacyNotice({ title: title.trim(), body: body.trim(), enforced_from: enforcedFrom }));
      notifySuccess('Aviso publicado.');
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo publicar el aviso.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <div>
        <label className={labelClass} htmlFor="privacy-title">Título</label>
        <input id="privacy-title" className={inputClass} value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} />
      </div>
      <div>
        <label className={labelClass} htmlFor="privacy-body">Texto del aviso</label>
        <textarea id="privacy-body" rows={18} className={inputClass} value={body} maxLength={40000} onChange={(event) => setBody(event.target.value)} />
      </div>
      <EnforcementFields value={enforcedFrom} onChange={setEnforcedFrom} />
      {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="submit" className={primaryButtonClass} disabled={saving}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Publicar
        </button>
      </div>
    </form>
  );
};

/** Publica el aviso o una versión nueva, partiendo del texto vigente. */
export const PrivacyNoticeDrawer = ({ open, ...form }: PrivacyNoticeDrawerProps) => {
  const [saving, setSaving] = useState(false);
  return (
    <DrawerShell open={open} title={form.current ? 'Nueva versión del aviso' : 'Publicar aviso'} onClose={form.onClose} busy={saving} widthClass="max-w-2xl">
      <PublishForm {...form} saving={saving} setSaving={setSaving} />
    </DrawerShell>
  );
};
