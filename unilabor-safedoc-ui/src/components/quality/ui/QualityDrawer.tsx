import type { LucideIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useEscapeStack } from '../../attendance/schedule/ModalShell';
import { QUALITY, qualityGradient, type QualityAccent } from './qualityStyles';

const TRANSITION_MS = 320;

interface QualityDrawerProps {
  open: boolean;
  icon: LucideIcon;
  title: string;
  subtitle?: ReactNode;
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
  /** Pie fijo (botones). */
  footer?: ReactNode;
  widthClass?: string;
  busy?: boolean;
  /** Color de otro módulo (por defecto, Calidad). */
  accent?: QualityAccent;
}

type PanelProps = Omit<QualityDrawerProps, 'open'> & { shown: boolean };

const DrawerPanel = ({ shown, icon: Icon, title, subtitle, eyebrow = 'Calidad · SGC', onClose, children, footer, widthClass = 'max-w-xl', busy = false, accent = QUALITY }: PanelProps) => {
  useEscapeStack(onClose, busy);
  return (
    <div
      className={`fixed inset-0 z-[60] flex justify-end bg-slate-900/30 backdrop-blur-sm transition-opacity ease-out motion-reduce:transition-none ${shown ? 'opacity-100' : 'opacity-0'}`}
      style={{ transitionDuration: `${TRANSITION_MS}ms` }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`flex h-full w-full ${widthClass} flex-col bg-white/95 shadow-2xl ring-1 ring-slate-900/5 backdrop-blur-xl transition-transform ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${shown ? 'translate-x-0' : 'translate-x-full'}`}
        style={{ transitionDuration: `${TRANSITION_MS}ms` }}
      >
        <div className="relative isolate shrink-0 overflow-hidden px-6 pb-5 pt-5 text-white" style={{ background: qualityGradient(125, accent) }}>
          <span className="q-aurora pointer-events-none absolute -right-14 -top-16 -z-10 h-48 w-48 rounded-full bg-white/20 blur-2xl" aria-hidden />
          <Icon className="myv-float pointer-events-none absolute -bottom-6 right-8 -z-10 text-white/10" size={110} strokeWidth={1.2} aria-hidden />
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur">
              <Icon size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">{eyebrow}</p>
              <h2 className="line-clamp-2 text-lg font-semibold tracking-tight">{title}</h2>
              {subtitle && <div className="mt-0.5 text-sm text-white/80">{subtitle}</div>}
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-full p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white disabled:opacity-40"
              aria-label="Cerrar"
            >
              <X size={18} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-3.5">{footer}</div>}
      </div>
    </div>
  );
};

/**
 * Panel lateral del módulo de Calidad: encabezado con el degradado teal, entra
 * deslizándose desde la derecha y sale igual. Va en un portal y comparte la pila
 * de Escape con los modales. El contenido se reinicia en cada apertura.
 */
export const QualityDrawer = ({ open, ...panel }: QualityDrawerProps) => {
  const [mounted, setMounted] = useState(open);
  const [entered, setEntered] = useState(false);
  // Al abrir se monta en el mismo render; la salida espera a que termine la transición.
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (open) {
      const frame = requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
      return () => cancelAnimationFrame(frame);
    }
    const timer = window.setTimeout(() => {
      setMounted(false);
      setEntered(false);
    }, TRANSITION_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  return mounted ? createPortal(<DrawerPanel shown={open && entered} {...panel} />, document.body) : null;
};
