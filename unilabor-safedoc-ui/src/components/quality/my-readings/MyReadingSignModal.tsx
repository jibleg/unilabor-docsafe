import { SignaturePad } from '../../helpdesk/SignaturePad';
import type { MyReading } from '../../../types/models';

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
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(11,34,53,0.28)] p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[rgba(0,65,106,0.1)] bg-white/96 shadow-2xl shadow-[rgba(0,65,106,0.18)]">
        <div className="border-b border-[rgba(0,65,106,0.08)] px-5 py-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--color-brand-500)]">
            Firma de conformidad
          </p>
          <h2 className="mt-1 text-base font-bold text-[var(--color-brand-700)]">
            {signTarget.document_title}
          </h2>
        </div>

        <div className="overflow-y-auto px-5 py-4">
          <p className="text-xs leading-relaxed text-[var(--unilabor-neutral)]">
            Declaro que recibí, consulté en su totalidad y comprendí el documento que antecede,
            y que manifiesto mi conformidad con su contenido. Firmo de manera autógrafa para
            constancia.
          </p>
          <div className="mt-3">
            <SignaturePad
              label="Firma autógrafa"
              hint="Firma con el dedo, el Apple Pencil o el mouse."
              onChange={onSignatureChange}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[rgba(0,65,106,0.08)] px-5 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={signing}
            className="rounded-lg border border-[rgba(0,65,106,0.12)] px-4 py-2 text-sm text-[var(--unilabor-neutral)] transition hover:bg-[rgba(191,212,230,0.28)] disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onSign}
            disabled={signing || !signature}
            className="rounded-lg bg-[var(--color-brand-700)] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
          >
            {signing ? 'Firmando…' : 'Firmar documento'}
          </button>
        </div>
      </div>
    </div>
);
