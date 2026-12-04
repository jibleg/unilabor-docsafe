import { SLIDING_INDICATOR_CLASS, useSlidingIndicator } from '../../../hooks/useSlidingIndicator';

export type ChipTone = 'brand' | 'slate' | 'amber' | 'sky' | 'emerald' | 'rose';

export interface StatusChipOption<T extends string> {
  value: T;
  label: string;
  count: number;
  tone: ChipTone;
}

interface ReadingStatusChipsProps<T extends string> {
  options: Array<StatusChipOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}

// Punto de color de cada estado (mismos colores que READER_STATUS_STYLE / STATUS_SEGMENTS).
const DOT: Record<ChipTone, string> = {
  brand: 'bg-teal-500',
  slate: 'bg-slate-400',
  amber: 'bg-amber-500',
  sky: 'bg-sky-500',
  emerald: 'bg-emerald-500',
  rose: 'bg-rose-500',
};

// Relleno de la pastilla deslizante: toma el color del estado elegido.
const FILL: Record<ChipTone, string> = {
  brand: 'bg-gradient-to-br from-teal-500 to-teal-700 shadow-md shadow-teal-600/25',
  slate: 'bg-slate-600 shadow-md shadow-slate-600/25',
  amber: 'bg-amber-500 shadow-md shadow-amber-500/25',
  sky: 'bg-sky-600 shadow-md shadow-sky-600/25',
  emerald: 'bg-emerald-600 shadow-md shadow-emerald-600/25',
  rose: 'bg-rose-600 shadow-md shadow-rose-600/25',
};

/**
 * Grupo de botones unido (button group) de estados con su conteo: el elegido
 * filtra la lista y la pastilla, con el color del estado, se desliza hasta él.
 */
export const ReadingStatusChips = <T extends string>({ options, value, onChange, ariaLabel = 'Estado de la lectura' }: ReadingStatusChipsProps<T>) => {
  const { containerRef, indicatorRef, itemRef } = useSlidingIndicator(value);
  const activeTone = options.find((option) => option.value === value)?.tone ?? 'brand';
  return (
    <div
      ref={containerRef}
      className="relative inline-flex max-w-full flex-wrap gap-0.5 rounded-xl border border-slate-200/80 bg-white/70 p-0.5 shadow-[0_6px_18px_-14px_rgba(15,23,42,0.3)] backdrop-blur"
      role="radiogroup"
      aria-label={ariaLabel}
    >
      <span ref={indicatorRef} className={`${SLIDING_INDICATOR_CLASS} rounded-[10px] ${FILL[activeTone]}`} aria-hidden />
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={itemRef(option.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={`relative z-10 inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-medium tabular-nums transition-colors duration-300 ${
              selected ? 'text-white' : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900'
            }`}
          >
            <span aria-hidden className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${selected ? 'bg-white/80' : DOT[option.tone]}`} />
            {option.label}
            <span
              className={`rounded-full px-1.5 text-[10px] font-semibold transition-colors duration-300 ${selected ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-500'}`}
            >
              {option.count}
            </span>
          </button>
        );
      })}
    </div>
  );
};
