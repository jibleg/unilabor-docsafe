import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useAuthStore } from '../store/useAuthStore';
import { moduleVisuals } from './brand/moduleVisuals';
import type { DateFieldAccent } from './DateField';

interface Props {
  /** 'AAAA-MM' o '' */
  value: string;
  onChange: (month: string) => void;
  /** 'AAAA-MM' */
  min?: string;
  /** 'AAAA-MM' */
  max?: string;
  /** Por defecto, el color del módulo activo. */
  accent?: DateFieldAccent;
  id?: string;
  title?: string;
  'aria-label'?: string;
  disabled?: boolean;
  /** Texto cuando no hay mes elegido. */
  placeholder?: string;
  /** Clases del botón (las del formulario donde vive). */
  inputClassName?: string;
  /** Clases del contenedor (márgenes, ancho). */
  className?: string;
}

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const FALLBACK_ACCENT: DateFieldAccent = { from: '#2f6f9f', to: '#00416a' };
const DEFAULT_INPUT = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition';
const POPOVER_WIDTH = 264;
const POPOVER_HEIGHT = 232;
const GAP = 6;

const withAlpha = (hex: string, alpha: number) => {
  const value = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
};

const toKey = (year: number, monthIndex: number) => `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
const currentKey = () => {
  const now = new Date();
  return toKey(now.getFullYear(), now.getMonth());
};
const parse = (value: string) => {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  return match ? { year: Number(match[1]), month: Number(match[2]) - 1 } : null;
};
const inRange = (key: string, min?: string, max?: string) => (!min || key >= min) && (!max || key <= max);

/** «Noviembre 2026» a partir de 'AAAA-MM'. */
const formatMonthValue = (value: string) => {
  const parsed = parse(value);
  return parsed ? `${MONTHS[parsed.month]} ${parsed.year}` : '';
};

/**
 * Selector de mes y año con el mismo estilo que DateField: botón con el mes en
 * texto y una rejilla de 12 meses en el color del módulo. Entrega 'AAAA-MM'.
 * La rejilla va en un portal (no la recortan modales ni drawers).
 */
export const MonthField = ({
  value,
  onChange,
  min,
  max,
  accent,
  id,
  title,
  'aria-label': ariaLabel,
  disabled,
  placeholder = 'Elige un mes',
  inputClassName,
  className,
}: Props) => {
  const popoverId = useId();
  const anchorRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const activeModule = useAuthStore((state) => state.activeModule);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const [viewYear, setViewYear] = useState(() => parse(value)?.year ?? new Date().getFullYear());

  useEffect(() => {
    if (!open) return;
    const inside = (target: EventTarget | null) =>
      Boolean(anchorRef.current?.contains(target as Node) || popoverRef.current?.contains(target as Node));
    const close = (event: Event) => {
      if (!inside(event.target)) setOpen(false);
    };
    const closeNow = () => setOpen(false);
    document.addEventListener('mousedown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', closeNow);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', closeNow);
    };
  }, [open]);

  const tone = accent ?? (activeModule ? moduleVisuals[activeModule] : null) ?? FALLBACK_ACCENT;
  const style = {
    '--df-main': tone.to,
    '--df-soft': withAlpha(tone.to, 0.1),
    '--df-ring': withAlpha(tone.to, 0.18),
  } as CSSProperties;
  const thisMonth = currentKey();
  const minYear = parse(min ?? '')?.year;
  const maxYear = parse(max ?? '')?.year;

  const openGrid = () => {
    if (disabled) return;
    const rect = anchorRef.current?.getBoundingClientRect();
    if (rect) {
      const below = window.innerHeight - rect.bottom;
      const upward = below < POPOVER_HEIGHT + GAP && rect.top > below;
      setPosition({
        top: upward ? Math.max(8, rect.top - POPOVER_HEIGHT - GAP) : rect.bottom + GAP,
        left: Math.min(Math.max(8, rect.left), window.innerWidth - POPOVER_WIDTH - 8),
      });
    }
    setViewYear(parse(value)?.year ?? new Date().getFullYear());
    setOpen(true);
  };

  const pick = (key: string) => {
    onChange(key);
    setOpen(false);
    anchorRef.current?.focus();
  };

  // Flechas izquierda/derecha cambian de mes sin abrir la rejilla.
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openGrid();
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const parsed = parse(value);
    if (!parsed) return;
    event.preventDefault();
    const date = new Date(parsed.year, parsed.month + (event.key === 'ArrowLeft' ? -1 : 1), 1);
    const key = toKey(date.getFullYear(), date.getMonth());
    if (inRange(key, min, max)) onChange(key);
  };

  const navButton =
    'flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-[var(--df-soft)] hover:text-[var(--df-main)] disabled:pointer-events-none disabled:opacity-30';

  return (
    <div className={className} style={style}>
      <button
        ref={anchorRef}
        id={id}
        type="button"
        title={title ?? 'Flechas ← → cambian de mes'}
        aria-label={ariaLabel ? `${ariaLabel}: ${formatMonthValue(value) || placeholder}` : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openGrid())}
        onKeyDown={handleKeyDown}
        className={`${inputClassName ?? DEFAULT_INPUT} ui-field inline-flex items-center gap-2 text-left ${
          open ? '!border-[var(--df-main)] !ring-4 !ring-[var(--df-ring)]' : ''
        } focus-visible:!border-[var(--df-main)] focus-visible:!ring-4 focus-visible:!ring-[var(--df-ring)]`}
      >
        <CalendarDays size={16} className="shrink-0 text-[var(--df-main)]" />
        <span className={`flex-1 whitespace-nowrap ${value ? 'font-medium' : 'text-slate-400'}`}>{formatMonthValue(value) || placeholder}</span>
        <ChevronDown size={14} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-label="Elegir mes"
            onMouseDown={(event) => event.preventDefault()}
            style={{ ...style, position: 'fixed', top: position.top, left: position.left, width: POPOVER_WIDTH }}
            className="z-[110] rounded-2xl border border-slate-200 bg-white p-3 text-left font-normal normal-case tracking-normal shadow-[0_12px_32px_-12px_rgba(15,23,42,0.25)]"
          >
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                aria-label="Año anterior"
                disabled={minYear !== undefined && viewYear <= minYear}
                onClick={() => setViewYear((y) => y - 1)}
                className={navButton}
              >
                <ChevronLeft size={16} />
              </button>
              <p className="text-sm font-semibold tabular-nums text-slate-800">{viewYear}</p>
              <button
                type="button"
                aria-label="Año siguiente"
                disabled={maxYear !== undefined && viewYear >= maxYear}
                onClick={() => setViewYear((y) => y + 1)}
                className={navButton}
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {SHORT.map((label, index) => {
                const key = toKey(viewYear, index);
                const selected = key === value;
                const isCurrent = key === thisMonth;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!inRange(key, min, max)}
                    aria-label={`${MONTHS[index]} ${viewYear}`}
                    aria-pressed={selected}
                    onClick={() => pick(key)}
                    className={`flex h-10 items-center justify-center rounded-lg text-sm transition ${
                      selected
                        ? 'bg-[var(--df-main)] font-semibold text-white'
                        : isCurrent
                          ? 'font-semibold text-[var(--df-main)] ring-1 ring-inset ring-[var(--df-main)] hover:bg-[var(--df-soft)]'
                          : 'text-slate-700 hover:bg-[var(--df-soft)] hover:text-[var(--df-main)]'
                    } disabled:cursor-not-allowed disabled:bg-transparent disabled:text-slate-200 disabled:ring-0`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="mt-2 flex items-center justify-end border-t border-slate-100 pt-2">
              <button
                type="button"
                disabled={!inRange(thisMonth, min, max)}
                onClick={() => pick(thisMonth)}
                className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--df-main)] transition hover:bg-[var(--df-soft)] disabled:opacity-40"
              >
                Este mes
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
