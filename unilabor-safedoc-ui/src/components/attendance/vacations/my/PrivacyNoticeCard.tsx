import { useState } from 'react';
import { Check, Loader2, ShieldCheck } from 'lucide-react';
import { signMyPrivacyNotice, type PrivacyNotice } from '../../../../api/service.api-attendance-privacy';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { formatDate } from '../../shared/format';
import { SignaturePad } from '../../../helpdesk/SignaturePad';
import { MySection } from './MySection';
import { RH_COLORS } from './vacationPalette';

interface PrivacyNoticeCardProps {
  notice: PrivacyNotice;
  /** Al firmar: se recarga la página y desaparecen esta tarjeta y el candado. */
  onSigned: () => Promise<void>;
}

const subtitleOf = (notice: PrivacyNotice): string => {
  if (notice.enforced) return 'Léelo y fírmalo para solicitar vacaciones';
  return notice.enforced_from ? `Léelo y fírmalo. Desde el ${formatDate(notice.enforced_from)} será necesario para solicitar vacaciones` : 'Léelo y fírmalo';
};

/** Aviso de privacidad por firmar. Solo se muestra mientras falte la firma. */
export const PrivacyNoticeCard = ({ notice, onSigned }: PrivacyNoticeCardProps) => {
  const [signature, setSignature] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sign = async () => {
    if (!signature) return;
    setSaving(true);
    try {
      await signMyPrivacyNotice(notice.id, signature);
      notifySuccess('Aviso firmado.');
      await onSigned();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo firmar el aviso.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <MySection icon={ShieldCheck} colors={RH_COLORS} title={notice.title} subtitle={subtitleOf(notice)}>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div
          role="region"
          aria-label="Texto del aviso"
          tabIndex={0}
          className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-2xl bg-slate-50 p-4 text-sm leading-relaxed text-[var(--unilabor-ink)] outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
        >
          {notice.body}
        </div>
        <div className="flex flex-col gap-3 rounded-2xl bg-violet-50 p-4">
          <SignaturePad label="Tu firma" hint="Traza tu firma con el dedo o el ratón." onChange={setSignature} />
          <button
            type="button"
            onClick={() => void sign()}
            disabled={!signature || saving}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-violet-700 px-4 text-sm font-bold text-white transition hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Check size={18} aria-hidden="true" />} Firmar aviso
          </button>
        </div>
      </div>
    </MySection>
  );
};
