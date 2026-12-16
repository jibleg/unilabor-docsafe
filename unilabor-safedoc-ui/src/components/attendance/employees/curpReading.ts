/** Localiza la CURP en el texto de la constancia (PDF) y la coteja con el colaborador. */

const CURP_IN_TEXT = /(?<![A-Z0-9])[A-Z]{4}\d{6}[HMX][A-Z]{5}[A-Z\d]\d(?![A-Z0-9])/g;

export interface CurpReading {
  curp: string;
  matchesName: boolean;
}

const words = (text: string): string[] =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().split(/[^A-Z]+/).filter((word) => word.length > 2);

const findCurps = (text: string): string[] => [...new Set(text.toUpperCase().match(CURP_IN_TEXT) ?? [])];

/** Mismo nombre salvo una palabra (abreviaturas como "Ma."), sin importar orden ni acentos. */
const sameName = (text: string, fullName: string): boolean => {
  const expected = [...new Set(words(fullName))];
  const found = words(text);
  const shared = expected.filter((word) => found.includes(word)).length;
  return shared > 0 && shared >= Math.max(Math.min(2, expected.length), expected.length - 1);
};

/** Quita las CURP anteriores: van en los renglones previos a "CURP's asociadas por corrección". */
const withoutReplaced = (lines: string[]): string[] => {
  const marker = lines.findIndex((line) => /asociadas por correcci/i.test(line));
  if (marker < 0) return lines;
  let start = marker;
  while (start > 0 && findCurps(lines[start - 1]).length > 0) start -= 1;
  return [...lines.slice(0, start), ...lines.slice(marker)];
};

/**
 * Lee la CURP vigente de los renglones del PDF. El nombre se busca renglon por renglon: la constancia
 * tambien trae el de quien la firma. Lanza un error con la causa si no hay una CURP unica.
 */
export const readCurpLines = (lines: string[], fullName: string): CurpReading => {
  const curps = findCurps(withoutReplaced(lines).join('\n'));
  if (!lines.some((line) => line.trim())) throw new Error('El PDF es una imagen escaneada, sin texto. Descarga la constancia de gob.mx/curp o captura la CURP.');
  if (curps.length === 0) throw new Error('El PDF no trae una CURP. Verifica que sea la constancia.');
  if (curps.length > 1) throw new Error('El PDF trae más de una CURP. Usa solo la constancia del colaborador.');
  return { curp: curps[0], matchesName: lines.some((line) => sameName(line, fullName)) };
};
