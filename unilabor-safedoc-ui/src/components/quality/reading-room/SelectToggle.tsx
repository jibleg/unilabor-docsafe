interface SelectToggleProps {
  checked: boolean;
  onChange: () => void;
  ariaLabel: string;
  disabled?: boolean;
  /** Tooltip; útil para explicar por qué está deshabilitado. */
  title?: string;
  /** Parte de la lista seleccionada (para «Todos»): el interruptor se ve a medias. */
  indeterminate?: boolean;
}

/**
 * Interruptor de selección (switch) para elegir lecturas a ampliar. Mismo
 * tamaño siempre: deshabilitado no desaparece, para que nada salte.
 */
export const SelectToggle = ({ checked, onChange, ariaLabel, disabled = false, title, indeterminate = false }: SelectToggleProps) => {
  const on = checked || indeterminate;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-500/20 disabled:cursor-not-allowed disabled:opacity-35 ${
        on ? 'bg-teal-600 shadow-sm shadow-teal-600/30' : 'bg-slate-200 hover:bg-slate-300'
      }`}
    >
      <span
        aria-hidden
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm ring-1 ring-slate-900/5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          checked ? 'translate-x-[18px]' : indeterminate ? 'translate-x-[9px]' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
};
