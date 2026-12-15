import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SearchableOption {
  value: string;
  label: string;
  hint?: string;
}

// Clases por paleta: institucional (por defecto) o la del módulo de Calidad.
const TONE_CLASSES = {
  brand: {
    trigger:
      'border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] text-[var(--unilabor-ink)] focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]',
    panel: 'border-[rgba(15,23,42,0.12)] shadow-[rgba(15,23,42,0.18)]',
    divider: 'border-[rgba(15,23,42,0.08)]',
    option: 'hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]',
    check: 'text-[var(--color-brand-700)]',
  },
  quality: {
    trigger:
      'border-slate-200/80 bg-white/80 text-slate-800 hover:border-slate-300 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10',
    panel: 'border-slate-200/80 shadow-slate-900/15',
    divider: 'border-slate-100',
    option: 'hover:bg-teal-50/70',
    check: 'text-teal-600',
  },
  rh: {
    trigger:
      'border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] text-[var(--unilabor-ink)] focus:border-violet-500 focus:ring-4 focus:ring-violet-500/15',
    panel: 'border-slate-200 shadow-slate-900/15',
    divider: 'border-slate-100',
    option: 'hover:bg-violet-50',
    check: 'text-violet-600',
  },
  analytical: {
    trigger:
      'border-slate-200/80 bg-white/80 text-slate-800 hover:border-slate-300 focus:border-lime-600 focus:ring-4 focus:ring-lime-600/10',
    panel: 'border-slate-200/80 shadow-slate-900/15',
    divider: 'border-slate-100',
    option: 'hover:bg-lime-50/70',
    check: 'text-lime-700',
  },
  admin: {
    trigger:
      'border-slate-200 bg-white text-slate-800 hover:border-slate-300 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10',
    panel: 'border-slate-200 shadow-slate-900/15',
    divider: 'border-slate-100',
    option: 'hover:bg-indigo-50',
    check: 'text-indigo-700',
  },
} as const;

interface SearchableSelectProps {
  value: string;
  options: SearchableOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  // false oculta la opcion vacia: para campos obligatorios que siempre tienen valor.
  clearable?: boolean;
  /** Paleta: institucional (por defecto), Calidad (teal), RH (violeta), Analítico (lima) o Administración (índigo). */
  tone?: keyof typeof TONE_CLASSES;
  /** Muestra la etiqueta completa de cada opción (hasta 2 líneas) en vez de cortarla. */
  wrapOptions?: boolean;
  /** compact: 36 px de alto, para alinearlo con otros controles en una misma fila. */
  size?: 'default' | 'compact';
  /** id del botón, para enlazarlo con un <label htmlFor>. */
  id?: string;
}

const COMBINING_MARKS = /[̀-ͯ]/g;

const normalize = (value: string): string =>
  value.normalize('NFD').replace(COMBINING_MARKS, '').toLowerCase();

export const SearchableSelect = ({
  value,
  options,
  onChange,
  placeholder = 'Selecciona...',
  emptyLabel = 'Sin seleccion',
  searchPlaceholder = 'Escribe para filtrar...',
  disabled = false,
  clearable = true,
  tone = 'brand',
  size = 'default',
  wrapOptions = false,
  id,
}: SearchableSelectProps) => {
  const toneClasses = TONE_CLASSES[tone];
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(() => options.find((option) => option.value === value) ?? null, [options, value]);

  const filtered = useMemo(() => {
    // Cada palabra escrita debe aparecer, en cualquier orden («fase 6 quimico»
    // encuentra «Fase 6 - Capacitación … — Químico»).
    const words = normalize(query).split(/\s+/).filter(Boolean);
    if (!words.length) {
      return options;
    }
    return options.filter((option) => {
      const haystack = normalize(`${option.label} ${option.hint ?? ''}`);
      return words.every((word) => haystack.includes(word));
    });
  }, [options, query]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    // Cierra el menú al hacer scroll de la PÁGINA (el menú es position:fixed y su
    // posición se calcula una sola vez). Pero ignora el scroll ORIGINADO dentro
    // del propio menú: con captura, window recibe también el scroll de la lista
    // interna, y sin este guard cerraría el dropdown al intentar desplazarlo.
    const handleScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) {
        return;
      }
      setOpen(false);
    };
    const handleResize = () => setOpen(false);
    document.addEventListener('mousedown', handlePointer);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      window.clearTimeout(focusTimer);
    };
  }, [open]);

  // Alto estimado del menu (barra de busqueda + lista max-h-60), usado solo
  // para decidir si abre hacia abajo o hacia arriba.
  const ESTIMATED_MENU_HEIGHT = 300;

  const openMenu = () => {
    if (disabled) {
      return;
    }
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      // El menu es position:fixed: si no cabe hacia abajo en el viewport,
      // scrollear la pagina no lo trae a la vista (queda fuera del viewport
      // sin importar el scroll). Se abre hacia arriba cuando hay mas espacio ahi.
      const openUpward = spaceBelow < ESTIMATED_MENU_HEIGHT && rect.top > spaceBelow;
      const top = openUpward ? Math.max(8, rect.top - ESTIMATED_MENU_HEIGHT - 4) : rect.bottom + 4;
      setPos({ top, left: rect.left, width: rect.width });
      setQuery('');
    }
    setOpen((current) => !current);
  };

  const select = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        onClick={openMenu}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`ui-field flex w-full items-center justify-between gap-2 rounded-xl border px-3 ${size === 'compact' ? 'h-9' : 'py-2.5'} text-left text-sm outline-none transition disabled:opacity-60 ${toneClasses.trigger}`}
      >
        {/* Una sola linea con puntos suspensivos: una etiqueta larga no debe hacer crecer el control
            (el texto completo queda en el tooltip). */}
        <span className={`min-w-0 truncate ${selected ? '' : 'text-[var(--unilabor-neutral)]'}`} title={selected?.label}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown size={16} className="shrink-0 text-[var(--unilabor-neutral)]" />
      </button>

      {open
        ? createPortal(
            <div
              ref={menuRef}
              style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width }}
              className={`z-[90] overflow-hidden rounded-xl border bg-white shadow-2xl ${toneClasses.panel}`}
            >
              <div className={`flex items-center gap-2 border-b px-3 py-2 ${toneClasses.divider}`}>
                <Search size={15} className="text-[var(--unilabor-neutral)]" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full bg-transparent text-sm text-[var(--unilabor-ink)] outline-none"
                />
              </div>
              <div className="max-h-60 overflow-y-auto py-1">
                {clearable ? (
                  <button
                    type="button"
                    onClick={() => select('')}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm text-[var(--unilabor-neutral)] transition ${toneClasses.option}`}
                  >
                    <span className="inline-flex items-center gap-2"><X size={14} /> {emptyLabel}</span>
                    {value === '' ? <Check size={14} className={toneClasses.check} /> : null}
                  </button>
                ) : null}
                {filtered.length === 0 ? (
                  <p className="px-3 py-3 text-sm text-[var(--unilabor-neutral)]">Sin coincidencias.</p>
                ) : (
                  filtered.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => select(option.value)}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm text-[var(--unilabor-ink)] transition ${toneClasses.option}`}
                    >
                      <span className="min-w-0">
                        <span
                          className={`block font-medium ${wrapOptions ? 'line-clamp-2' : 'truncate'}`}
                          title={option.label}
                        >
                          {option.label}
                        </span>
                        {option.hint ? <span className="block truncate text-xs text-[var(--unilabor-neutral)]">{option.hint}</span> : null}
                      </span>
                      {option.value === value ? <Check size={14} className={`shrink-0 ${toneClasses.check}`} /> : null}
                    </button>
                  ))
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
};
