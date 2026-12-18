import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, RefreshCw } from 'lucide-react';
import { getMySignedNotice, grantMyBiometricConsent, type MySignedNotice } from '../../../../api/service.api-attendance-privacy';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { SignaturePad } from '../../../helpdesk/SignaturePad';
import { primaryButtonClass, secondaryButtonClass } from '../../employees/ui';
import { DrawerShell } from '../../schedule/DrawerShell';
import { formatDateTime } from '../../shared/format';

interface Props {
  open: boolean;
  withdrawnAt: string | null;
  onClose: () => void;
  onGranted: () => Promise<void>;
}

/** Firma para volver a autorizar el uso de rostro y huella. */
const GrantForm = ({ withdrawnAt, onGranted, saving, setSaving }: { withdrawnAt: string; onGranted: () => Promise<void>; saving: boolean; setSaving: (value: boolean) => void }) => {
  const [signature, setSignature] = useState<string | null>(null);

  const grant = async () => {
    if (!signature) return;
    setSaving(true);
    try {
      await grantMyBiometricConsent(signature);
      notifySuccess('Autorización guardada. Recursos Humanos debe volver a registrar tu rostro o huella.');
      await onGranted();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo guardar tu autorización.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-3">
      <p className="text-sm text-amber-900">
        Retiraste tu consentimiento el {formatDateTime(withdrawnAt)}. Si quieres volver a checar con tu rostro o huella, firma para autorizar su uso conforme a este aviso.
      </p>
      <SignaturePad label="Tu firma" hint="Traza tu firma con el dedo o el ratón." onChange={setSignature} />
      <button type="button" className={primaryButtonClass} disabled={!signature || saving} onClick={() => void grant()}>
        {saving ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />} Volver a autorizar
      </button>
    </div>
  );
};

/** El aviso de privacidad que firmó el colaborador, para leerlo cuando quiera. */
export const MyPrivacyDrawer = ({ open, withdrawnAt, onClose, onGranted }: Props) => {
  const [notice, setNotice] = useState<MySignedNotice | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    () =>
      getMySignedNotice()
        .then((signed) => {
          setNotice(signed);
          setError('');
        })
        .catch((err) => setError(getApiErrorMessage(err, 'No se pudo abrir tu aviso de privacidad.'))),
    [],
  );

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const subtitle = notice ? `Versión ${notice.version} · Firmado el ${formatDateTime(notice.signed_at)}` : undefined;
  return (
    <DrawerShell open={open} title={notice?.title ?? 'Mi aviso de privacidad'} subtitle={subtitle} onClose={onClose} busy={saving}>
      {error ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-red-800">{error}</p>
          <button type="button" className={secondaryButtonClass} onClick={() => void load()}><RefreshCw size={15} aria-hidden="true" /> Reintentar</button>
        </div>
      ) : !notice ? (
        <p className="flex items-center gap-2 text-sm text-[var(--unilabor-neutral)]"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Cargando…</p>
      ) : (
        <div className="space-y-4">
          {!notice.is_current ? <p className="text-xs text-[var(--unilabor-neutral)]">Esta versión ya no está vigente.</p> : null}
          {withdrawnAt && notice.is_current ? <GrantForm withdrawnAt={withdrawnAt} onGranted={onGranted} saving={saving} setSaving={setSaving} /> : null}
          <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--unilabor-ink)]">{notice.body}</div>
        </div>
      )}
    </DrawerShell>
  );
};
