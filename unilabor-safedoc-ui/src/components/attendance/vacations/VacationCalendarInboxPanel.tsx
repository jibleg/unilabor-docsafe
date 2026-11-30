import { useState } from 'react';
import { FileText, Loader2, PenLine } from 'lucide-react';
import { getSignatureInboxPdfUrl, signFromInbox } from '../../../api/service.api-signature-inbox';
import { getApiErrorMessage } from '../../../api/service.parsers';
import type { PendingSigner, SignatureInboxEntry, SignatureInboxSignOutcome } from '../../../types/models';
import { notifyError, notifyWarning } from '../../../utils/notify';
import { SignaturePad } from '../../helpdesk/SignaturePad';
import { buttonClass, formatDateTime, primaryButtonClass } from '../../rh/supervision/supervision-ui';

interface Props {
  entry: SignatureInboxEntry;
  onBusyChange: (busy: boolean) => void;
  onSigned: (result: SignatureInboxSignOutcome) => void;
  onBehalfOf?: PendingSigner | null;
}

/**
 * REH-REG-014 (calendarizacion de vacaciones o su adenda) abierto desde el Buzon
 * de firmas del Director General: PDF y firma. Con su firma queda publicada.
 */
export const VacationCalendarInboxPanel = ({ entry, onBusyChange, onSigned, onBehalfOf = null }: Props) => {
  const behalfId = onBehalfOf?.employee_id ?? null;
  const [signature, setSignature] = useState<string | null>(null);
  const [busy, setBusy] = useState<'pdf' | 'sign' | null>(null);
  const pending = entry.has_pending;

  const openPdf = async () => {
    setBusy('pdf');
    try {
      window.open(await getSignatureInboxPdfUrl(entry.kind, entry.id, behalfId), '_blank', 'noopener');
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo generar el PDF.'));
    } finally {
      setBusy(null);
    }
  };

  const sign = async () => {
    if (!signature) return notifyWarning(onBehalfOf ? 'Carga el archivo de la firma.' : 'Traza tu firma.');
    setBusy('sign');
    onBusyChange(true);
    try {
      onSigned(await signFromInbox(entry.kind, entry.id, signature, behalfId));
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo registrar tu firma.'));
    } finally {
      setBusy(null);
      onBusyChange(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-semibold text-[var(--unilabor-ink)]">{entry.title}</p>
        <p className="text-xs text-[var(--unilabor-neutral)]">{entry.employee_name} · {entry.detail}</p>
        <p className="mt-1 text-xs text-[var(--unilabor-neutral)]">
          {pending
            ? `Enviado a firma${entry.requested_by_name ? ` por ${entry.requested_by_name}` : ''} el ${formatDateTime(entry.requested_at)}.`
            : `Firmado el ${formatDateTime(entry.my_signed_at)}.`}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--unilabor-neutral)]">Revisa el calendario y la lista de vacaciones antes de firmar.</p>
        <button type="button" onClick={() => void openPdf()} disabled={busy !== null} className={buttonClass} title="Ver el documento completo en PDF">
          {busy === 'pdf' ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />} Ver {entry.form_code} (PDF)
        </button>
      </div>
      {pending ? (
        <section className="space-y-3 rounded-2xl border border-[rgba(0,65,106,0.1)] bg-[rgba(248,251,253,0.9)] p-4">
          <SignaturePad
            label={`${onBehalfOf ? `Firma de ${onBehalfOf.full_name}` : 'Tu firma'} · Director General`}
            hint={onBehalfOf ? 'Carga el archivo de su firma (PNG, JPG o BMP)' : 'Firma con el dedo, lápiz o mouse, o carga una imagen de tu firma'}
            onChange={setSignature}
            allowUpload
            uploadOnly={onBehalfOf !== null}
          />
          <p className="text-xs leading-5 text-[var(--unilabor-neutral)]">Con la firma del Director General el documento queda autorizado y se avisa a los colaboradores.</p>
          <div className="flex justify-end">
            <button type="button" onClick={() => void sign()} disabled={busy !== null} className={primaryButtonClass}>
              {busy === 'sign' ? <Loader2 size={14} className="animate-spin" /> : <PenLine size={14} />} Firmar
            </button>
          </div>
        </section>
      ) : (
        <p className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800">Documento firmado y publicado.</p>
      )}
    </div>
  );
};
