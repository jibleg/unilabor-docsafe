import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { moduleGradient, moduleVisuals } from './brand/moduleVisuals';
import { useAuthStore } from '../store/useAuthStore';
import { useScrollLock } from '../hooks/useScrollLock';
import {
  getConfirmState,
  resolveConfirm,
  subscribeConfirm,
} from '../utils/confirm';

/**
 * Punto de montaje del modal de confirmacion. Debe renderizarse UNA sola vez en
 * el arbol (p. ej. en App, junto al ToastContainer). Es bloqueante: el backdrop
 * cubre la app y captura el clic; Escape o clic fuera = cancelar.
 */
export const ConfirmHost = () => {
  const [active, setActive] = useState(getConfirmState());
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  // Las confirmaciones neutras toman el color del módulo activo; las delicadas, rojo.
  const activeModule = useAuthStore((state) => state.activeModule);
  useScrollLock(Boolean(active));

  useEffect(() => subscribeConfirm(() => setActive(getConfirmState())), []);

  useEffect(() => {
    if (!active) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        resolveConfirm(false);
      }
    };
    document.addEventListener('keydown', onKey);
    // Enfoca el boton de confirmacion para navegacion por teclado.
    confirmButtonRef.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [active]);

  if (!active) {
    return null;
  }

  const visual = activeModule ? moduleVisuals[activeModule] : null;
  const danger = active.variant === 'danger';
  const accent = danger ? 'linear-gradient(135deg, #f43f5e, #be123c)' : visual ? moduleGradient(visual, 135) : 'linear-gradient(135deg, #1e73b4, #00416a)';
  const glow = danger ? 'rgba(244,63,94,0.35)' : (visual?.glow ?? 'rgba(0,65,106,0.3)');
  const Icon = danger ? AlertTriangle : HelpCircle;

  return (
    <div
      className="module-switch-fade fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={active.title}
      onMouseDown={() => resolveConfirm(false)}
    >
      <div
        className="myv-rise w-full max-w-sm overflow-hidden rounded-3xl bg-white/95 p-6 ring-1 ring-white/60 backdrop-blur-xl"
        style={{ boxShadow: `0 40px 80px -30px ${glow}` }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl text-white" style={{ background: accent, boxShadow: `0 12px 24px -12px ${glow}` }}>
          <Icon size={22} strokeWidth={1.8} />
        </span>
        <p className="mt-4 text-base font-semibold tracking-tight text-slate-900">{active.title}</p>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{active.description}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
            onClick={() => resolveConfirm(false)}
          >
            Cancelar
          </button>
          <button
            ref={confirmButtonRef}
            type="button"
            className="q-sheen rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:-translate-y-px hover:brightness-110"
            style={{ background: accent, boxShadow: `0 10px 22px -12px ${glow}` }}
            onClick={() => resolveConfirm(true)}
          >
            {active.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
