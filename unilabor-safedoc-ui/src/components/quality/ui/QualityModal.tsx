import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useEscapeStack } from '../../attendance/schedule/ModalShell';
import { QUALITY, qualityGradient, type QualityAccent } from './qualityStyles';

interface QualityModalProps {
  icon: LucideIcon;
  title: string;
  subtitle?: ReactNode;
  /** Texto pequeño sobre el título (por defecto «Calidad · SGC»). */
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
  /** Botones del pie (alineados a la derecha). */
  footer?: ReactNode;
  widthClass?: string;
  /** Alto fijo del panel (p. ej. «h-[min(720px,88vh)]»): el modal no cambia de tamaño al filtrar o cargar. */
  heightClass?: string;
  /** Impide cerrar (Escape, fondo, X) mientras se guarda. */
  busy?: boolean;
  /** Tono del encabezado: teal del módulo o rosa para acciones delicadas. */
  tone?: 'quality' | 'danger';
  /** Cerrar con clic fuera. Apagado por defecto: en un formulario o firma, un clic fuera perdería lo capturado. */
  closeOnBackdrop?: boolean;
  /** Color de otro módulo (cuando tone es «quality»). */
  accent?: QualityAccent;
}

const DANGER_GRADIENT = 'linear-gradient(125deg, #f43f5e, #be123c)';

/**
 * Modal emergente del módulo de Calidad: encabezado tipo hero con el degradado
 * del módulo, cuerpo desplazable y pie. Se monta en un portal (no queda atrapado
 * en contenedores con transform o backdrop-filter) y Escape cierra solo el de encima.
 * Montarlo condicionalmente: `{open && <QualityModal …/>}`.
 */
export const QualityModal = ({
  icon: Icon,
  title,
  subtitle,
  eyebrow = 'Calidad · SGC',
  onClose,
  children,
  footer,
  widthClass = 'max-w-lg',
  heightClass = '',
  busy = false,
  tone = 'quality',
  closeOnBackdrop = false,
  accent = QUALITY,
}: QualityModalProps) => {
  useEscapeStack(onClose, busy);
  const background = tone === 'danger' ? DANGER_GRADIENT : qualityGradient(125, accent);
  const glow = tone === 'danger' ? 'rgba(244,63,94,0.35)' : accent.glow;

  return createPortal(
    <div
      className="module-switch-fade fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => closeOnBackdrop && !busy && onClose()}
    >
      <div
        className={`myv-rise flex max-h-[92vh] w-full ${widthClass} ${heightClass} flex-col overflow-hidden rounded-3xl bg-white/95 ring-1 ring-white/60 backdrop-blur-xl`}
        style={{ boxShadow: `0 40px 80px -30px ${glow}` }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="relative isolate shrink-0 overflow-hidden px-6 pb-5 pt-5 text-white" style={{ background }}>
          <span className="q-aurora pointer-events-none absolute -right-12 -top-16 -z-10 h-44 w-44 rounded-full bg-white/20 blur-2xl" aria-hidden />
          <Icon className="myv-float pointer-events-none absolute -bottom-5 right-6 -z-10 text-white/10" size={100} strokeWidth={1.2} aria-hidden />
          <div className="flex items-start justify-between gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur">
              <Icon size={20} />
            </span>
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
          <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">{eyebrow}</p>
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          {subtitle && <div className="mt-1 text-sm text-white/80">{subtitle}</div>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-3.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
};
