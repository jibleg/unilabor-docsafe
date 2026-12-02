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

// Mismos colores que los estados de lectura (READER_STATUS_STYLE / STATUS_SEGMENTS).
const TONE: Record<ChipTone, { active: string; idle: string; dot: string }> = {
  brand: {
    active: 'border-[var(--color-brand-700)] bg-[var(--color-brand-700)] text-white',
    idle: 'border-[rgba(0,65,106,0.15)] bg-white text-[var(--color-brand-700)] hover:bg-[rgba(0,65,106,0.05)]',
    dot: 'bg-[var(--color-brand-500)]',
  },
  slate: { active: 'border-slate-500 bg-slate-500 text-white', idle: 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100', dot: 'bg-slate-400' },
  amber: { active: 'border-amber-500 bg-amber-500 text-white', idle: 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100', dot: 'bg-amber-400' },
  sky: { active: 'border-sky-600 bg-sky-600 text-white', idle: 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100', dot: 'bg-sky-500' },
  emerald: {
    active: 'border-emerald-600 bg-emerald-600 text-white',
    idle: 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
    dot: 'bg-emerald-500',
  },
  rose: { active: 'border-rose-600 bg-rose-600 text-white', idle: 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100', dot: 'bg-rose-500' },
};

/** Grupo de botones de estado con su conteo; el elegido filtra la lista. */
export const ReadingStatusChips = <T extends string>({ options, value, onChange, ariaLabel = 'Estado de la lectura' }: ReadingStatusChipsProps<T>) => (
  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={ariaLabel}>
    {options.map((option) => {
      const selected = option.value === value;
      const tone = TONE[option.tone];
      return (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={selected}
          onClick={() => onChange(option.value)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums transition ${selected ? tone.active : tone.idle}`}
        >
          {selected ? null : <span aria-hidden className={`h-2 w-2 rounded-full ${tone.dot}`} />}
          {option.label}
          <span className={`rounded-full px-1.5 text-[10px] font-bold ${selected ? 'bg-white/25' : 'bg-white/70'}`}>{option.count}</span>
        </button>
      );
    })}
  </div>
);
