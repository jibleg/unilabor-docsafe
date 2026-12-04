import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CalendarPlus, CalendarX2, Loader2, Palmtree, Send, Sun, X } from 'lucide-react';
import type { DraftEvaluation } from '../../../../types/vacations';
import { modalBackdropClass } from '../../employees/ui';
import { ATTENDANCE_COLORS } from './vacationPalette';
import { fmtDays } from './useCountUp';

interface SubmitConfirmModalProps {
  kindLabel: string;
  addList: string[];
  removeList: string[];
  evaluation: DraftEvaluation;
  reason: string;
  signature: string;
  sending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const longDate = (date: string): string =>
  new Date(`${date}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '').replace(/ de /g, ' ');

/** Confirmacion antes de enviar la solicitud a RH: encabezado tipo hero, resumen de dias, motivo y firma. Bloqueante; Escape cancela. */
export const SubmitConfirmModal = ({ kindLabel, addList, removeList, evaluation, reason, signature, sending, onCancel, onConfirm }: SubmitConfirmModalProps) => {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const total = addList.length + removeList.length;
  const left = evaluation.allotment.available_days - evaluation.net_days;

  useEffect(() => {
    confirmRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !sending) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel, sending]);

  // Portal al body: la seccion padre tiene animacion con transform y atraparia al `fixed`.
  return createPortal(
    <div className={modalBackdropClass} role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !sending && onCancel()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="myv-confirm-title"
        className="myv-rise flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
      >
        <header
          className="relative overflow-hidden px-6 pb-6 pt-7 text-white"
          style={{
            background: `radial-gradient(circle at 85% 10%, rgba(253,186,116,0.6), transparent 45%), linear-gradient(125deg, ${ATTENDANCE_COLORS[0]}, ${ATTENDANCE_COLORS[1]} 60%, #6d28d9)`,
          }}
        >
          <Sun className="myv-spin pointer-events-none absolute -right-5 -top-5 text-amber-200/40" size={110} aria-hidden="true" />
          <Palmtree className="myv-sway pointer-events-none absolute -bottom-3 right-4 text-white/15" size={110} aria-hidden="true" />
          <button
            type="button"
            onClick={onCancel}
            disabled={sending}
            className="absolute right-3 top-3 rounded-full bg-white/15 p-1.5 text-white ring-1 ring-white/30 transition hover:bg-white/25 disabled:opacity-40"
            aria-label="Cerrar"
          >
            <X size={16} aria-hidden="true" />
          </button>
          <p className="relative inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-widest ring-1 ring-white/25">
            <Send size={12} aria-hidden="true" /> {kindLabel}
          </p>
          <h2 id="myv-confirm-title" className="relative mt-3 text-2xl font-extrabold leading-tight">
            ¿Enviar tu solicitud a RH?
          </h2>
          <p className="relative mt-3 flex items-baseline gap-2">
            <span className="text-5xl font-black tabular-nums leading-none">{total}</span>
            <span className="text-sm font-semibold text-white/90">día{total === 1 ? '' : 's'} en esta solicitud</span>
          </p>
        </header>

        <div className="space-y-4 overflow-y-auto px-6 py-5">
          <ul className="flex flex-wrap gap-1.5">
            {removeList.map((date) => (
              <li key={`r-${date}`} className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
                <CalendarX2 size={12} aria-hidden="true" /> <span className="line-through">{longDate(date)}</span>
              </li>
            ))}
            {addList.map((date) => (
              <li
                key={`a-${date}`}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-white"
                style={{ background: `linear-gradient(120deg, ${ATTENDANCE_COLORS[0]}, ${ATTENDANCE_COLORS[1]})` }}
              >
                <CalendarPlus size={12} aria-hidden="true" /> {longDate(date)}
              </li>
            ))}
          </ul>

          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              ['Descuenta', fmtDays(evaluation.net_days), 'text-pink-700'],
              ['Cupo libre', fmtDays(evaluation.allotment.available_days), 'text-[var(--color-brand-700)]'],
              ['Te quedarían', fmtDays(left), left < 0 ? 'text-rose-700' : 'text-emerald-700'],
            ].map(([label, value, tone]) => (
              <div key={label} className="rounded-2xl bg-[rgba(248,251,253,0.95)] px-2 py-2 ring-1 ring-[rgba(0,65,106,0.06)]">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">{label}</p>
                <p className={`text-xl font-black ${tone}`}>{value}</p>
              </div>
            ))}
          </div>

          {evaluation.warnings.length ? (
            <ul className="space-y-1 rounded-2xl bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              {evaluation.warnings.map((warning) => (
                <li key={warning}>• {warning}</li>
              ))}
            </ul>
          ) : null}

          {reason.trim() ? (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">Motivo</p>
              <p className="mt-0.5 text-xs text-[var(--unilabor-ink)]">{reason.trim()}</p>
            </div>
          ) : null}

          <div className="flex items-center gap-3 rounded-2xl border border-dashed border-[rgba(0,65,106,0.15)] px-3 py-2">
            <img src={signature} alt="Tu firma" className="h-12 w-32 object-contain" />
            <p className="text-[11px] text-[var(--unilabor-neutral)]">Con tu firma, RH recibirá el formato REH-REG-016 para analizarlo.</p>
          </div>
        </div>

        <footer className="flex gap-2 border-t border-[rgba(0,65,106,0.06)] px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={sending}
            className="flex-1 rounded-2xl px-4 py-2.5 text-sm font-semibold text-[var(--unilabor-ink)] ring-1 ring-[rgba(0,65,106,0.14)] transition hover:bg-[rgba(191,212,230,0.25)] disabled:opacity-40"
          >
            Revisar
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            disabled={sending}
            className="inline-flex flex-[1.4] items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold text-white shadow-lg transition hover:-translate-y-0.5 disabled:opacity-60"
            style={{ background: `linear-gradient(120deg, ${ATTENDANCE_COLORS[0]}, ${ATTENDANCE_COLORS[1]})`, boxShadow: `0 14px 28px -14px ${ATTENDANCE_COLORS[1]}` }}
          >
            {sending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />} Sí, enviar
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
};
