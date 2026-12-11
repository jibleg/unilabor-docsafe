import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  displayToIso,
  fromIsoDate,
  isWithinRange,
  isoToDisplay,
  maskDateInput,
  monthGrid,
  todayIsoDate,
} from '../utils/dateInput';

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
  accent?: DateFieldAccent;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
  /** Clases del input (las del formulario donde vive), sin el ícono. */
  inputClassName?: string;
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
const DEFAULT_ACCENT: DateFieldAccent = { from: '#3b82f6', to: '#1d4ed8' };
const DEFAULT_INPUT =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition';

/** '#8b5cf6' -> 'rgba(139,92,246,a)' para fondos suaves del acento. */
const withAlpha = (hex: string, alpha: number) => {
  const value = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
};

/**
 * Fecha escribible en DD/MM/AAAA (pone las diagonales sola) con calendario
 * plano al hacer clic, en el color del módulo. Entrega siempre 'AAAA-MM-DD'.
 * Si lo escrito no es una fecha válida o queda fuera de rango, al salir del
 * campo vuelve al último valor bueno.
 */
export const DateField = ({
  value,
  onChange,
  min,
  max,
  accent = DEFAULT_ACCENT,
  id,
  ariaLabel,
  disabled,
  inputClassName,
}: Props) => {
  const popoverId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(() => isoToDisplay(value));
  const [syncedValue, setSyncedValue] = useState(value);
  const [problem, setProblem] = useState<string | null>(null);
  const invalid = problem !== null;
  const [open, setOpen] = useState(false);
  const initial = fromIsoDate(value) ?? new Date();
  const [view, setView] = useState({
    year: initial.getFullYear(),
    month: initial.getMonth(),
  });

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
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const today = todayIsoDate();
  const style = {
    '--df-main': accent.to,
    '--df-soft': withAlpha(accent.to, 0.1),
    '--df-ring': withAlpha(accent.to, 0.18),
  } as CSSProperties;

  const commit = (iso: string) => {
    onChange(iso);
    setDraft(isoToDisplay(iso));
    setProblem(null);
  };

  const handleType = (raw: string) => {
    const masked = maskDateInput(raw);
    setDraft(masked);
    if (masked.length < 10) {
      setProblem(null);
      return;
    }
    const iso = displayToIso(masked);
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
    if (event.key === 'Escape') setOpen(false);
    if (event.key === 'ArrowDown' || (event.key === 'Enter' && !open)) {
      event.preventDefault();
      setOpen(true);
    }
  };

  const shiftMonth = (delta: number) =>
    setView((prev) => {
      const date = new Date(prev.year, prev.month + delta, 1);
      return { year: date.getFullYear(), month: date.getMonth() };
    });

  const pick = (iso: string) => {
    commit(iso);
    setOpen(false);
    inputRef.current?.focus();
  };

  const canGoBack = !min || `${view.year}-${String(view.month + 1).padStart(2, '0')}-01` > min;
  const nextFirst = new Date(view.year, view.month + 1, 1);
  const canGoForward =
    !max || `${nextFirst.getFullYear()}-${String(nextFirst.getMonth() + 1).padStart(2, '0')}-01` <= max;
  const todayAllowed = isWithinRange(today, min, max);

  return (
    <div ref={rootRef} className="relative" style={style}>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD/MM/AAAA"
          aria-label={ariaLabel}
          aria-invalid={invalid}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? popoverId : undefined}
          disabled={disabled}
          value={draft}
          maxLength={10}
          onChange={(event) => handleType(event.target.value)}
          onClick={() => !disabled && setOpen(true)}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className={`${inputClassName ?? DEFAULT_INPUT} pr-10 tabular-nums ${
            invalid
              ? '!border-rose-400 focus:!border-rose-400 focus:!ring-4 focus:!ring-rose-100'
              : 'focus:!border-[var(--df-main)] focus:!ring-4 focus:!ring-[var(--df-ring)]'
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label="Abrir calendario"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setOpen((prev) => !prev);
            inputRef.current?.focus();
          }}
          className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-[var(--df-soft)] hover:text-[var(--df-main)] disabled:opacity-40"
        >
          <CalendarDays size={16} />
        </button>
      </div>
      {problem && <p className="mt-1 text-[11px] text-rose-600">{problem}</p>}

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Elegir fecha"
          onMouseDown={(event) => event.preventDefault()}
          className="absolute left-0 top-full z-50 mt-2 w-[17.5rem] rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.25)]"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              aria-label="Mes anterior"
              disabled={!canGoBack}
              onClick={() => shiftMonth(-1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-[var(--df-soft)] hover:text-[var(--df-main)] disabled:pointer-events-none disabled:opacity-30"
            >
              <ChevronLeft size={16} />
            </button>
            <p className="text-sm font-semibold text-slate-800">
              {MONTHS[view.month]} <span className="font-medium text-slate-500">{view.year}</span>
            </p>
            <button
              type="button"
              aria-label="Mes siguiente"
              disabled={!canGoForward}
              onClick={() => shiftMonth(1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-[var(--df-soft)] hover:text-[var(--df-main)] disabled:pointer-events-none disabled:opacity-30"
            >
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
              const allowed = isWithinRange(cell.iso, min, max);
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={!allowed}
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
            <span className="text-[11px] text-slate-400">También puede escribirla</span>
            <button
              type="button"
              disabled={!todayAllowed}
              onClick={() => pick(today)}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--df-main)] transition hover:bg-[var(--df-soft)] disabled:opacity-40"
            >
              Hoy
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
