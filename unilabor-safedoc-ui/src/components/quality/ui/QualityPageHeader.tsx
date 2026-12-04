import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { QUALITY, qualityGradient } from './qualityStyles';

interface QualityPageHeaderProps {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  /** Botones a la derecha. */
  actions?: ReactNode;
  /** Fila opcional bajo el título (indicadores, chips). */
  children?: ReactNode;
}

/** Encabezado común de las páginas de Calidad: ícono con el degradado del módulo, título y acciones. */
export const QualityPageHeader = ({ icon: Icon, title, subtitle, actions, children }: QualityPageHeaderProps) => (
  <header className="myv-rise relative isolate space-y-4">
    <div
      className="q-breathe pointer-events-none absolute -left-10 -top-16 -z-10 h-48 w-72 rounded-full blur-3xl"
      style={{ background: `radial-gradient(closest-side, ${QUALITY.glow}, transparent)` }}
      aria-hidden
    />
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3.5">
        <span
          className="q-sheen flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white transition-transform duration-300 hover:-rotate-6 hover:scale-105"
          style={{ background: qualityGradient(), boxShadow: `0 12px 24px -12px ${QUALITY.glow}` }}
          aria-hidden
        >
          <Icon size={21} strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-700/80">Calidad · SGC</p>
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-slate-900">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    {children}
  </header>
);

/** Botón principal del módulo, con el degradado teal. */
export const QualityPrimaryButton = ({ className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type="button"
    {...props}
    className={`q-sheen inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:-translate-y-px hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    style={{ background: qualityGradient(), boxShadow: `0 10px 22px -12px ${QUALITY.glow}` }}
  >
    {children}
  </button>
);
