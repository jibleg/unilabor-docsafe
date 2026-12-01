/**
 * Busqueda de texto sin importar acentos ni mayusculas: «Jose» encuentra
 * «José», «nuñez» encuentra «Núñez», «PEREZ» encuentra «Pérez». Es la misma
 * regla que aplica el servidor con public.f_unaccent.
 */

const COMBINING_MARKS = /[̀-ͯ]/g;

/** Texto en minusculas, sin acentos (la ñ queda como n) y con espacios simples. */
export const normalizeSearch = (value: string | null | undefined): string =>
  (value ?? '').normalize('NFD').replace(COMBINING_MARKS, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * true si el termino aparece en alguno de los textos (sin acentos ni
 * mayusculas). Un termino vacio coincide con todo.
 */
export const matchesSearch = (term: string | null | undefined, ...values: Array<string | null | undefined>): boolean => {
  const needle = normalizeSearch(term);
  if (!needle) return true;
  return values.some((value) => normalizeSearch(value).includes(needle));
};
