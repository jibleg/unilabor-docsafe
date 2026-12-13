import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useAuthStore } from '../store/useAuthStore';
import {
  displayToIso,
  fromIsoDate,
  isWithinRange,
  isoToDisplay,
  maskDateInput,
  monthGrid,
  todayIsoDate,
} from '../utils/dateInput';
import { moduleVisuals } from './brand/moduleVisuals';

/** Colores del módulo (moduleVisuals): `to` es el tono principal. */
export interface DateFieldAccent {
  from: string;
  to: string;
}

interface Props {
  /** 'AAAA-MM-DD' o '' */
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  /** Por defecto, el color del módulo activo. */
  accent?: DateFieldAccent;
  id?: string;
  name?: string;
  title?: string;
  'aria-label'?: string;
  disabled?: boolean;
  /** Obligatoria: no se puede dejar vacía (sin «Borrar»; al vaciar vuelve al valor). */
  required?: boolean;
  /** Clases del input (las del formulario donde vive), sin el ícono. */
  inputClassName?: string;
  /** Clases del contenedor (márgenes, ancho). */
  className?: string;
}

const MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];
const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const FALLBACK_ACCENT: DateFieldAccent = { from: '#2f6f9f', to: '#00416a' };
const DEFAULT_INPUT =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition';
const POPOVER_WIDTH = 280;
const POPOVER_HEIGHT = 356;
const GAP = 6;

/** '#8b5cf6' -> 'rgba(139,92,246,a)' para fondos suaves del acento. */
const withAlpha = (hex: string, alpha: number) => {
  const value = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
};

const monthStart = (year: number, month: number) => {
  const date = new Date(year, month, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
};

/**
 * Fecha escribible en DD/MM/AAAA (pone las diagonales sola) con calendario
 * plano al hacer clic, en el color del módulo. Entrega siempre 'AAAA-MM-DD'
 * (o '' si se vacía y no es obligatoria). Si lo escrito no es una fecha válida
 * o queda fuera de rango, al salir del campo vuelve al último valor bueno.
 * El calendario va en un portal (no lo recortan modales ni drawers).
 */
export const DateField = ({
  value,
  onChange,
  min,
  max,
  accent,
  id,
  name,
  title,
  'aria-label': ariaLabel,
  disabled,
  required,
  inputClassName,
  className,
}: Props) => {
  const popoverId = useId();
  const anchorRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeModule = useAuthStore((state) => state.activeModule);
  const [draft, setDraft] = useState(() => isoToDisplay(value));
  const [syncedValue, setSyncedValue] = useState(value);
  const [problem, setProblem] = useState<string | null>(null);
  const invalid = problem !== null;
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const initial = fromIsoDate(value) ?? new Date();
  const [view, setView] = useState({ year: initial.getFullYear(), month: initial.getMonth() });

  // El valor cambió desde fuera: refleja el texto y el mes visible (sin efecto).
  if (syncedValue !== value) {
    setSyncedValue(value);
    setDraft(isoToDisplay(value));
    setProblem(null);
    const date = fromIsoDate(value);
    if (date) setView({ year: date.getFullYear(), month: date.getMonth() });
  }

  useEffect(() => {
    if (!open) return;
    const inside = (target: EventTarget | null) =>
      Boolean(anchorRef.current?.contains(target as Node) || popoverRef.current?.contains(target as Node));
    const close = (event: Event) => {
      if (!inside(event.target)) setOpen(false);
    };
    const closeNow = () => setOpen(false);
    document.addEventListener('mousedown', close);
    // El calendario es fixed y se ubica al abrir: si la página o un modal se desplaza, se cierra.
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
  const today = todayIsoDate();

  const openCalendar = () => {
    if (disabled || open) return;
    const rect = anchorRef.current?.getBoundingClientRect();
    if (rect) {
      const below = window.innerHeight - rect.bottom;
      const upward = below < POPOVER_HEIGHT + GAP && rect.top > below;
      setPosition({
        top: upward ? Math.max(8, rect.top - POPOVER_HEIGHT - GAP) : rect.bottom + GAP,
        left: Math.min(Math.max(8, rect.left), window.innerWidth - POPOVER_WIDTH - 8),
      });
    }
    setOpen(true);
  };

  const commit = (iso: string) => {
    onChange(iso);
    setDraft(isoToDisplay(iso));
    setProblem(null);
  };

  const handleType = (raw: string) => {
    const masked = maskDateInput(raw);
    setDraft(masked);
    if (masked === '' && !required) {
      if (value !== '') onChange('');
      setProblem(null);
      return;
    }
    if (masked.length < 10) {
      setProblem(null);
      return;
    }
    const iso = displayToIso(masked);
    // Con fecha inválida se cierra el calendario: taparía el aviso.
    if (!iso || (max && iso > max) || (min && iso < min)) setOpen(false);
    if (!iso) {
      setProblem('Esa fecha no existe.');
    } else if (max && iso > max) {
      setProblem(`No puede ser posterior al ${isoToDisplay(max)}.`);
    } else if (min && iso < min) {
      setProblem(`No puede ser anterior al ${isoToDisplay(min)}.`);
    } else {
      commit(iso);
      const date = fromIsoDate(iso)!;
      setView({ year: date.getFullYear(), month: date.getMonth() });
    }
  };

  const handleBlur = () => {
    if (draft !== isoToDisplay(value)) {
      setDraft(isoToDisplay(value));
      setProblem(null);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openCalendar();
    }
  };

  const shiftMonth = (delta: number) =>
    setView((prev) => {
      const date = new Date(prev.year, prev.month + delta, 1);
      return { year: date.getFullYear(), month: date.getMonth() };
    });

  const pick = (iso: string) => {
    if (iso) commit(iso);
    else {
      onChange('');
      setDraft('');
      setProblem(null);
    }
    setOpen(false);
    inputRef.current?.focus();
  };

  const canGoBack = !min || monthStart(view.year, view.month) > min;
  const canGoForward = !max || monthStart(view.year, view.month + 1) <= max;
  const todayAllowed = isWithinRange(today, min, max);

  const navButton =
    'flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-[var(--df-soft)] hover:text-[var(--df-main)] disabled:pointer-events-none disabled:opacity-30';
  const footerButton =
    'rounded-lg px-2.5 py-1 text-xs font-semibold transition hover:bg-[var(--df-soft)] disabled:opacity-40';

  return (
    <div className={className} style={style}>
      <div ref={anchorRef} className="relative">
        <input
          ref={inputRef}
          id={id}
          name={name}
          title={title}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD/MM/AAAA"
          aria-label={ariaLabel}
          aria-invalid={invalid}
          aria-description={problem ?? undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? popoverId : undefined}
          disabled={disabled}
          required={required}
          value={draft}
          maxLength={10}
          onChange={(event) => handleType(event.target.value)}
          onClick={openCalendar}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className={`${inputClassName ?? DEFAULT_INPUT} !pr-10 tabular-nums ${
            invalid
              ? '!border-rose-400 focus:!border-rose-400 focus:!ring-4 focus:!ring-rose-100'
              : 'focus:!border-[var(--df-main)] focus:!ring-4 focus:!ring-[var(--df-ring)]'
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          // Atajo para el ratón: el teclado abre el calendario desde el campo (clic o flecha abajo).
          // Oculto al lector para no ensuciar el nombre del campo cuando va dentro de un <label>.
          aria-hidden="true"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (open) setOpen(false);
            else openCalendar();
            inputRef.current?.focus();
          }}
          className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-[var(--df-soft)] hover:text-[var(--df-main)] disabled:opacity-40"
        >
          <CalendarDays size={16} />
        </button>
      </div>
      {/* El aviso se pinta con CSS (no es texto del DOM): muchos campos van dentro de un <label>
          y su texto cambiaría el nombre del campo. El lector de pantalla lo recibe por aria-description. */}
      {problem && (
        <p
          aria-hidden="true"
          data-problem={problem}
          className="mt-1 text-[11px] font-normal normal-case tracking-normal text-rose-600 before:content-[attr(data-problem)]"
        />
      )}

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-label="Elegir fecha"
            onMouseDown={(event) => event.preventDefault()}
            style={{ ...style, position: 'fixed', top: position.top, left: position.left, width: POPOVER_WIDTH }}
            className="z-[110] rounded-2xl border border-slate-200 bg-white p-3 text-left font-normal normal-case tracking-normal shadow-[0_12px_32px_-12px_rgba(15,23,42,0.25)]"
          >
            <div className="mb-2 flex items-center justify-between">
              <button type="button" aria-label="Mes anterior" disabled={!canGoBack} onClick={() => shiftMonth(-1)} className={navButton}>
                <ChevronLeft size={16} />
              </button>
              <p className="text-sm font-semibold text-slate-800">
                {MONTHS[view.month]} <span className="font-medium text-slate-500">{view.year}</span>
              </p>
              <button type="button" aria-label="Mes siguiente" disabled={!canGoForward} onClick={() => shiftMonth(1)} className={navButton}>
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-0.5 text-center">
              {WEEKDAYS.map((day, index) => (
                <span key={index} className="pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  {day}
                </span>
              ))}
              {monthGrid(view.year, view.month).map((cell) => {
                const selected = cell.iso === value;
                const isToday = cell.iso === today;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={!isWithinRange(cell.iso, min, max)}
                    aria-label={isoToDisplay(cell.iso)}
                    aria-pressed={selected}
                    onClick={() => pick(cell.iso)}
                    className={`flex h-9 items-center justify-center rounded-lg text-sm tabular-nums transition ${
                      selected
                        ? 'bg-[var(--df-main)] font-semibold text-white'
                        : isToday
                          ? 'font-semibold text-[var(--df-main)] ring-1 ring-inset ring-[var(--df-main)] hover:bg-[var(--df-soft)]'
                          : cell.inMonth
                            ? 'text-slate-700 hover:bg-[var(--df-soft)] hover:text-[var(--df-main)]'
                            : 'text-slate-300 hover:bg-slate-50'
                    } disabled:cursor-not-allowed disabled:bg-transparent disabled:text-slate-200 disabled:ring-0`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
              {!required && value ? (
                <button type="button" onClick={() => pick('')} className={`${footerButton} text-slate-500`}>
                  Borrar
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">También puede escribirla</span>
              )}
              <button type="button" disabled={!todayAllowed} onClick={() => pick(today)} className={`${footerButton} text-[var(--df-main)]`}>
                Hoy
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
