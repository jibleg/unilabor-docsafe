/**
 * Utilidades del campo de fecha escribible (DateField): convierten entre el
 * formato que ve el usuario (DD/MM/AAAA) y el que guarda la app (AAAA-MM-DD).
 * Todo en hora local: nunca toISOString(), que en México adelanta el día por la noche.
 */

const pad = (value: number) => String(value).padStart(2, '0');

/** Date local -> 'AAAA-MM-DD'. */
export const toIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Hoy en hora local, 'AAAA-MM-DD'. */
export const todayIsoDate = (): string => toIsoDate(new Date());

/** 'AAAA-MM-DD' -> Date local (mediodía no hace falta: se construye por partes). */
export const fromIsoDate = (iso: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
};

/** 'AAAA-MM-DD' -> 'DD/MM/AAAA' ('' si no es válida). */
export const isoToDisplay = (iso: string): string => {
  const date = fromIsoDate(iso);
  return date ? `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}` : '';
};

/**
 * Máscara mientras se escribe: deja solo dígitos y pone las diagonales
 * («11122026» -> «11/12/2026»). Admite borrar sin pelear con las diagonales.
 */
export const maskDateInput = (raw: string): string => {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
};

/** 'DD/MM/AAAA' completo y real -> 'AAAA-MM-DD'; si no, null (31/02, 00/05, etc.). */
export const displayToIso = (display: string): string | null => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(display.trim());
  if (!match) return null;
  const [, d, m, y] = match;
  const iso = `${y}-${m}-${d}`;
  return fromIsoDate(iso) ? iso : null;
};

/** ¿La fecha ISO queda dentro de [min, max]? (comparación de texto: el formato ISO ordena bien). */
export const isWithinRange = (iso: string, min?: string, max?: string): boolean =>
  (!min || iso >= min) && (!max || iso <= max);

/**
 * Celdas del mes para el calendario, de lunes a domingo. Incluye días del mes
 * anterior y siguiente para completar semanas (6 filas fijas, sin saltos de alto).
 */
export const monthGrid = (year: number, month: number): Array<{ iso: string; day: number; inMonth: boolean }> => {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // lunes = 0
  const start = new Date(year, month, 1 - offset);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    return { iso: toIsoDate(date), day: date.getDate(), inMonth: date.getMonth() === month };
  });
};
