import { useState } from 'react';
import { MessageSquareText, PenLine, RotateCcw } from 'lucide-react';
import { SignaturePad } from '../../../../helpdesk/SignaturePad';
import { reasonRequired, type MyKind } from './wizardLogic';

interface StepSignProps {
  kind: MyKind;
  reason: string;
  onReason: (value: string) => void;
  signature: string | null;
  onSignature: (value: string | null) => void;
}

/** Paso 4: motivo (obligatorio por fuerza mayor) y firma gráfica del REH-REG-016. */
export const StepSign = ({ kind, reason, onReason, signature, onSignature }: StepSignProps) => {
  const required = reasonRequired(kind);
  // La firma ya hecha (al volver a este paso) se muestra como imagen; el lienzo sigue montado mientras se traza.
  const [kept, setKept] = useState(Boolean(signature));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <label className="block rounded-2xl bg-pink-50 p-4">
        <span className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-pink-700">
          <MessageSquareText size={16} aria-hidden="true" /> Motivo {required ? '· obligatorio' : '· opcional'}
        </span>
        <textarea
          rows={4}
          className="w-full rounded-xl border-0 bg-white px-3 py-2 text-sm text-slate-800 outline-none ring-2 ring-transparent transition focus:ring-pink-400"
          placeholder={required ? 'Explica el imprevisto (mínimo 5 caracteres)…' : 'Algo que RH deba saber…'}
          value={reason}
          maxLength={1000}
          onChange={(event) => onReason(event.target.value)}
        />
      </label>
      <div className="rounded-2xl bg-violet-50 p-4">
        <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-violet-700">
          <PenLine size={16} aria-hidden="true" /> Firma
        </p>
        {kept && signature ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-white p-3">
            <img src={signature} alt="Tu firma" className="h-16 w-40 object-contain" />
            <button
              type="button"
              onClick={() => {
                setKept(false);
                onSignature(null);
              }}
              title="Firmar de nuevo"
              aria-label="Firmar de nuevo"
              className="rounded-full bg-violet-100 p-2 text-violet-700 transition hover:bg-violet-200"
            >
              <RotateCcw size={16} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <SignaturePad label="Firma de quien solicita" hint="Traza tu firma con el dedo o el ratón." onChange={onSignature} />
        )}
      </div>
    </div>
  );
};
