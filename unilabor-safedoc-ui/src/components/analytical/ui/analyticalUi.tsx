import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ANALYTICAL, EYEBROW, analyticalGradient } from './analyticalStyles';

interface HeaderProps {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children?: ReactNode;
}

/** Encabezado de página del módulo: ícono con el degradado lima, título y acciones. */
export const AnalyticalPageHeader = ({ icon: Icon, title, subtitle, actions, children }: HeaderProps) => (
  <header className="myv-rise relative isolate space-y-4">
    <div
      className="q-breathe pointer-events-none absolute -left-10 -top-16 -z-10 h-48 w-72 rounded-full blur-3xl"
      style={{ background: `radial-gradient(closest-side, ${ANALYTICAL.glow}, transparent)` }}
      aria-hidden
    />
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3.5">
        <span
          className="q-sheen flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white"
          style={{ background: analyticalGradient(), boxShadow: `0 12px 24px -12px ${ANALYTICAL.glow}` }}
          aria-hidden
        >
          <Icon size={21} strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-lime-700/90">{EYEBROW}</p>
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-slate-900">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    {children}
  </header>
);

/** Botón principal del módulo, con el degradado lima. */
export const AnalyticalPrimaryButton = ({ className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type="button"
    {...props}
    className={`q-sheen inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:-translate-y-px hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    style={{ background: analyticalGradient(), boxShadow: `0 10px 22px -12px ${ANALYTICAL.glow}` }}
  >
    {children}
  </button>
);

/** Interruptor accesible (activo/inactivo, asignado/no asignado). */
export const AnalyticalToggle = ({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition disabled:opacity-50 ${checked ? '' : 'bg-slate-300'}`}
    style={checked ? { background: analyticalGradient() } : undefined}
  >
    <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : 'translate-x-0.5'}`} />
  </button>
);

/** Estado vacío dentro de una tarjeta. */
export const EmptyState = ({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-lime-50 text-lime-700">
      <Icon size={22} />
    </span>
    <p className="text-sm font-semibold text-slate-700">{title}</p>
    {hint && <p className="max-w-md text-xs text-slate-500">{hint}</p>}
  </div>
);
