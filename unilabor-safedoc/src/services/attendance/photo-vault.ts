import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getJwtSecret } from '../../config/env';

/**
 * Fotos de asistencia cifradas en disco (AES-256-GCM). ATTENDANCE_PHOTO_KEY define
 * la llave; sin ella se deriva de JWT_SECRET. Para leer se prueban ambas, asi que
 * definirla despues no deja ilegible lo ya guardado. Los archivos anteriores al
 * cifrado se leen tal cual hasta que el proceso nocturno los cifra.
 */

const MAGIC = Buffer.from('SDPHOTO1');
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MAGIC.length + IV_BYTES + TAG_BYTES;

const photoKeys = (): Buffer[] => {
  const own = process.env.ATTENDANCE_PHOTO_KEY?.trim();
  const derived = Buffer.from(hkdfSync('sha256', getJwtSecret(), 'safedoc', 'attendance-photos', 32));
  return own ? [createHash('sha256').update(own).digest(), derived] : [derived];
};

export const isEncryptedPhoto = (bytes: Buffer): boolean => bytes.length >= HEADER_BYTES && bytes.subarray(0, MAGIC.length).equals(MAGIC);

export const encryptPhoto = (plain: Buffer): Buffer => {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', photoKeys()[0]!, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
};

export const decryptPhoto = (stored: Buffer): Buffer => {
  if (!isEncryptedPhoto(stored)) return stored;
  const iv = stored.subarray(MAGIC.length, MAGIC.length + IV_BYTES);
  const tag = stored.subarray(MAGIC.length + IV_BYTES, HEADER_BYTES);
  for (const key of photoKeys()) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(stored.subarray(HEADER_BYTES)), decipher.final()]);
    } catch {
      // Otra llave, o el archivo fue alterado.
    }
  }
  throw new Error('No se pudo descifrar la fotografia: la llave cambio o el archivo fue alterado.');
};

export const writePhotoFile = async (full: string, plain: Buffer): Promise<void> => {
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, encryptPhoto(plain), { flag: 'wx', mode: 0o600 });
};

/** Foto descifrada; null si el archivo no existe. */
export const readPhotoFile = async (full: string): Promise<Buffer | null> => {
  let stored: Buffer;
  try {
    stored = await readFile(full);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  return decryptPhoto(stored);
};

const IMAGE_FILE = /\.(jpe?g|png|webp)$/i;

/** Cifra lo que siga en claro. El archivo se reemplaza solo tras comprobar que se puede descifrar. */
export const encryptStoredPhotos = async (directory: string): Promise<number> => {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  let encrypted = 0;
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      encrypted += await encryptStoredPhotos(full);
      continue;
    }
    if (!entry.isFile() || !IMAGE_FILE.test(entry.name)) continue;
    const plain = await readFile(full);
    if (isEncryptedPhoto(plain)) continue;
    const temporary = `${full}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, encryptPhoto(plain), { flag: 'wx', mode: 0o600 });
      if (!decryptPhoto(await readFile(temporary)).equals(plain)) throw new Error(`El cifrado de ${entry.name} no coincide con el original.`);
      await rename(temporary, full);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
    encrypted += 1;
  }
  return encrypted;
};
