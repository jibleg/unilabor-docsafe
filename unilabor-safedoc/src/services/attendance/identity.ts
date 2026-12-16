/** Claves oficiales del registro de jornada: CURP, RFC y registro patronal del IMSS. */

const clean = (value: string): string => value.toUpperCase().replace(/[\s-]/g, '');

const CURP_PATTERN =
  /^[A-Z][AEIOUX][A-Z]{2}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[HMX](AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[A-Z\d]\d$/;
const CURP_ALPHABET = '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';

export const normalizeCurp = clean;

/** Formato y digito verificador (ultima posicion) de una CURP ya normalizada. */
export const isValidCurp = (curp: string): boolean => {
  if (!CURP_PATTERN.test(curp)) return false;
  const sum = [...curp.slice(0, 17)].reduce((total, char, index) => total + CURP_ALPHABET.indexOf(char) * (18 - index), 0);
  return (10 - (sum % 10)) % 10 === Number(curp[17]);
};

/** Para consulta: solo las primeras 4 y las ultimas 2 posiciones. */
export const maskCurp = (curp: string | null): string | null => (curp ? `${curp.slice(0, 4)}••••••••••••${curp.slice(-2)}` : null);

export type PersonType = 'individual' | 'company';

export const normalizeTaxId = clean;

const TAX_ID_PATTERN: Record<PersonType, RegExp> = {
  individual: /^[A-ZÑ&]{4}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z\d]{3}$/,
  company: /^[A-ZÑ&]{3}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z\d]{3}$/,
};

/** RFC segun el tipo de persona: fisica 13 caracteres, moral 12. */
export const isValidTaxId = (taxId: string, personType: PersonType): boolean => TAX_ID_PATTERN[personType].test(taxId);

export const normalizeEmployerRegistration = clean;
export const isValidEmployerRegistration = (value: string): boolean => /^[A-Z\d]\d{9,10}$/.test(value);
