import { moduleVisuals } from './brand/moduleVisuals';
import type { ModuleCode } from '../types/models';

export interface ToggleProps {
  /** Módulo al que pertenece la pantalla: da el color de encendido y del foco. */
  module: ModuleCode;
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Texto visible al lado del interruptor: pulsarlo también lo cambia. */
  label?: string;
  /** Nombre accesible cuando no hay texto visible que lo describa (filas de tabla). */
  ariaLabel?: string;
  disabled?: boolean;
  title?: string;
  className?: string;
}

/** Clases completas (Tailwind no detecta las armadas por partes). */
const FOCUS_RING: Record<ModuleCode, string> = {
  QUALITY: 'focus-visible:ring-teal-500/25',
  RH: 'focus-visible:ring-violet-500/25',
  HELPDESK: 'focus-visible:ring-amber-500/25',
  ATTENDANCE: 'focus-visible:ring-pink-500/25',
  ANALYTICAL: 'focus-visible:ring-lime-500/25',
  PROVIDERS: 'focus-visible:ring-sky-500/25',
  ADMIN: 'focus-visible:ring-indigo-500/25',
};

/**
 * Interruptor común de SafeDoc (en lugar de checks). Sin `label` va dentro de un
 * <label> propio (con su texto) o en una celda con `ariaLabel`.
 */
export const Toggle = ({ module, checked, onChange, label, ariaLabel, disabled = false, title, className = '' }: ToggleProps) => {
  const control = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition focus:outline-none focus-visible:ring-4 ${FOCUS_RING[module]} disabled:cursor-not-allowed disabled:opacity-50 ${checked ? '' : 'bg-slate-300 enabled:hover:bg-slate-400'} ${className}`}
      style={checked ? { background: moduleVisuals[module].to } : undefined}
    >
      <span aria-hidden="true" className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
    </button>
  );
  if (!label) return control;
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--unilabor-ink)]">
      {control}
      {label}
    </label>
  );
};
