import { useState, type FormEvent } from 'react';
import { Loader2, Send } from 'lucide-react';
import { sendAccounting } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { AccountingReport } from '../../../../types/vacations';
import { notifySuccess } from '../../../../utils/notify';
import { inputClass, labelClass, modalBackdropClass, modalPanelClass, primaryButtonClass, secondaryButtonClass } from '../../employees/ui';
import { fmtDate } from '../vacationFormat';

interface Props {
  report: AccountingReport;
  /** Ultimo correo al que se envio una relacion. */
  defaultEmail: string;
  onClose: () => void;
  onSent: () => void;
}

/** Manda la relacion por correo con el Excel adjunto. */
export const AccountingSendModal = ({ report, defaultEmail, onClose, onSent }: Props) => {
  const [email, setEmail] = useState(defaultEmail);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError('');
    try {
      await sendAccounting(report.id, email.trim(), message.trim());
      notifySuccess('Correo enviado a Contabilidad.');
      onSent();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo enviar el correo.'));
      setSending(false);
    }
  };

  return (
    <div className={modalBackdropClass} role="dialog" aria-modal="true" aria-label="Enviar a Contabilidad">
      <form className={`${modalPanelClass} max-w-md`} onSubmit={(event) => void submit(event)}>
        <div className="border-b border-[rgba(15,23,42,0.08)] px-5 py-4">
          <h2 className="text-base font-bold text-[var(--color-brand-700)]">Enviar a Contabilidad</h2>
          <p className="mt-1 text-xs text-[var(--unilabor-neutral)]">
            {fmtDate(report.period_from)} al {fmtDate(report.period_to)} · {report.rows} {report.rows === 1 ? 'colaborador' : 'colaboradores'} · Excel adjunto
          </p>
        </div>
        <div className="space-y-3 px-5 py-4">
          <div>
            <label className={labelClass} htmlFor="acc-email">Correo</label>
            <input id="acc-email" type="email" required maxLength={200} className={inputClass} value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="acc-message">Mensaje (opcional)</label>
            <textarea id="acc-message" rows={3} maxLength={1000} className={inputClass} value={message} onChange={(event) => setMessage(event.target.value)} />
          </div>
          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-[rgba(15,23,42,0.08)] px-5 py-3">
          <button type="button" className={secondaryButtonClass} disabled={sending} onClick={onClose}>Cancelar</button>
          <button type="submit" className={primaryButtonClass} disabled={sending}>
            {sending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Send size={15} aria-hidden="true" />} Enviar
          </button>
        </div>
      </form>
    </div>
  );
};
