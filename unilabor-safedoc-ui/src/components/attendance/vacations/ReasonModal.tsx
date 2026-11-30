import { useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { inputClass, labelClass, modalBackdropClass, modalPanelClass, primaryButtonClass, secondaryButtonClass } from '../employees/ui';

interface ReasonModalProps {
  title: string;
  description?: string;
  confirmLabel: string;
  /** Campos extra arriba del motivo (p. ej. dias de ajuste o vigencia). */
  children?: ReactNode;
  reasonLabel?: string;
  minLength?: number;
  onConfirm: (reason: string) => Promise<string | null>;
  onClose: () => void;
}

/** Modal para acciones que exigen motivo; `onConfirm` devuelve un mensaje de error o null si salio bien. */
export const ReasonModal = ({ title, description, confirmLabel, children, reasonLabel = 'Motivo', minLength = 5, onConfirm, onClose }: ReasonModalProps) => {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (reason.trim().length < minLength) return setError(`Escribe el motivo (mínimo ${minLength} caracteres).`);
    setSaving(true);
    const message = await onConfirm(reason.trim());
    setSaving(false);
    if (message) setError(message);
    else onClose();
  };
  return (
    <div className={modalBackdropClass} role="dialog" aria-modal="true" aria-label={title}>
      <div className={`${modalPanelClass} max-w-md`}>
        <div className="border-b border-[rgba(0,65,106,0.08)] px-5 py-4">
          <h2 className="text-base font-bold text-[var(--color-brand-700)]">{title}</h2>
          {description ? <p className="mt-1 text-xs text-[var(--unilabor-neutral)]">{description}</p> : null}
        </div>
        <div className="space-y-3 px-5 py-4">
          {children}
          <div>
            <label className={labelClass} htmlFor="reason-modal-text">{reasonLabel}</label>
            <textarea id="reason-modal-text" rows={3} className={inputClass} value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
          </div>
          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-[rgba(0,65,106,0.08)] px-5 py-3">
          <button type="button" className={secondaryButtonClass} disabled={saving} onClick={onClose}>Cancelar</button>
          <button type="button" className={primaryButtonClass} disabled={saving} onClick={() => void submit()}>
            {saving ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null} {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
