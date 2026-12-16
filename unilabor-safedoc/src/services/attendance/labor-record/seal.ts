import { createHash, createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { getJwtSecret } from '../../../config/env';

/**
 * Sello de los documentos emitidos: HMAC-SHA256 con una llave que solo tiene el
 * servidor. ATTENDANCE_SEAL_KEY la define; sin ella se deriva de JWT_SECRET
 * (cambiarlo impediria comprobar el sello de lo ya emitido, por eso se guarda
 * el identificador de la llave usada).
 */

const sealKey = (): Buffer => {
  const own = process.env.ATTENDANCE_SEAL_KEY?.trim();
  return own
    ? createHash('sha256').update(own).digest()
    : Buffer.from(hkdfSync('sha256', getJwtSecret(), 'safedoc', 'attendance-labor-record-seal', 32));
};

export const sha256 = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');

export const sealKeyId = (): string => sha256(Buffer.concat([Buffer.from('key-id:'), sealKey()])).slice(0, 16);

export const seal = (text: string): string => createHmac('sha256', sealKey()).update(text).digest('hex');

export const sealMatches = (text: string, expected: string): boolean => {
  const actual = Buffer.from(seal(text), 'hex');
  const given = Buffer.from(expected, 'hex');
  return actual.length === given.length && timingSafeEqual(actual, given);
};
