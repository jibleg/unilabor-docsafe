import { Loader2, PenLine } from 'lucide-react';
import { SignaturePad } from '../../helpdesk/SignaturePad';
import type { MyReading } from '../../../types/models';
import { QualityModal } from '../ui/QualityModal';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { qGhostButton } from '../ui/qualityStyles';

interface MyReadingSignModalProps {
  signTarget: MyReading;
  signature: string | null;
  signing: boolean;
  onSignatureChange: (value: string | null) => void;
  onCancel: () => void;
  onSign: () => void;
}

/** Firma exprés de una lectura ya completa, sin reabrir el visor. */
export const MyReadingSignModal = ({ signTarget, signature, signing, onSignatureChange, onCancel, onSign }: MyReadingSignModalProps) => (
  <QualityModal
    icon={PenLine}
    eyebrow="Firma de conformidad"
    title={signTarget.document_title}
    onClose={onCancel}
    busy={signing}
    footer={
      <>
        <button type="button" onClick={onCancel} disabled={signing} className={qGhostButton}>
          Cancelar
        </button>
        <QualityPrimaryButton onClick={onSign} disabled={signing || !signature}>
          {signing ? <Loader2 size={16} className="animate-spin" /> : <PenLine size={16} />}
          {signing ? 'Firmando…' : 'Firmar documento'}
        </QualityPrimaryButton>
      </>
    }
  >
    <p className="rounded-xl bg-slate-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 ring-1 ring-slate-900/[0.04]">
      Declaro que recibí, consulté en su totalidad y comprendí el documento que antecede, y que manifiesto mi conformidad con su contenido. Firmo de manera
      autógrafa para constancia.
    </p>
    <div className="mt-4">
      <SignaturePad label="Firma autógrafa" hint="Firma con el dedo, el Apple Pencil o el mouse." onChange={onSignatureChange} />
    </div>
  </QualityModal>
);
