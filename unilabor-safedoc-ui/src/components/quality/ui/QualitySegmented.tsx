import type { LucideIcon } from 'lucide-react';
import { SLIDING_INDICATOR_CLASS, useSlidingIndicator } from '../../../hooks/useSlidingIndicator';
import { QUALITY, qualityGradient, type QualityAccent } from './qualityStyles';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  title?: string;
}

interface QualitySegmentedProps<T extends string> {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  /** Color de otro módulo (por defecto, Calidad). */
  accent?: QualityAccent;
  /** 'field': misma altura que los campos de formulario (42 px) para alinearse con ellos. */
  size?: 'sm' | 'field';
}

/** Selector segmentado de Calidad: la pastilla teal se desliza hasta la opción elegida. */
export const QualitySegmented = <T extends string>({ options, value, onChange, ariaLabel, accent = QUALITY, size = 'sm' }: QualitySegmentedProps<T>) => {
  const { containerRef, indicatorRef, itemRef } = useSlidingIndicator(value);
  return (
    <div
      ref={containerRef}
      className={`relative flex rounded-xl border border-slate-200/80 bg-white/70 p-0.5 backdrop-blur ${size === 'field' ? 'h-[42px] items-stretch' : ''}`}
      role="group"
      aria-label={ariaLabel}
    >
      <span
        ref={indicatorRef}
        className={`${SLIDING_INDICATOR_CLASS} rounded-[10px]`}
        style={{ background: qualityGradient(135, accent), boxShadow: `0 8px 18px -10px ${accent.glow}` }}
        aria-hidden
      />
      {options.map((option) => {
        const selected = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            ref={itemRef(option.value)}
            type="button"
            title={option.title}
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={`relative z-10 inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-semibold transition-colors duration-300 ${
              selected ? 'text-white' : `text-slate-600 ${accent === QUALITY ? 'hover:text-teal-700' : 'hover:text-slate-900'}`
            }`}
          >
            {Icon && <Icon size={14} />} {option.label}
          </button>
        );
      })}
    </div>
  );
};
