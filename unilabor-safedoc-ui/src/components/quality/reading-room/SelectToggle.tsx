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
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(124,173,211,0.6)] disabled:cursor-not-allowed disabled:opacity-35 ${
        on ? 'bg-[var(--color-brand-700)]' : 'bg-[rgba(0,65,106,0.18)]'
      }`}
    >
      <span
        aria-hidden
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-[18px]' : indeterminate ? 'translate-x-[9px]' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
};
