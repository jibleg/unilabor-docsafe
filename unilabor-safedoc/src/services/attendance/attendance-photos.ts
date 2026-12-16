import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { writePhotoFile } from './photo-vault';
import type { DetectedImage } from './punch-mapping';

/**
 * Fotos de las checadas. photo_path se guarda RELATIVO a este directorio base
 * ('AAAA-MM/<uuid>.<ext>'); quien las sirva debe resolverlas con resolvePunchPhotoPath.
 */

export const getPunchPhotosDir = (): string =>
  path.resolve(process.env.DIRECTORY_UPLOAD_ATTENDANCE?.trim() || path.join('uploads', 'attendance-punches'));

/** Ruta absoluta de una foto; null si el valor intenta salir del directorio base. */
export const resolvePunchPhotoPath = (photoPath: string): string | null => {
  const base = getPunchPhotosDir();
  const full = path.resolve(base, photoPath);
  return full.startsWith(base + path.sep) ? full : null;
};

export const savePunchPhoto = async (image: DetectedImage, now: Date = new Date()): Promise<string> => {
  const relative = `${now.toISOString().slice(0, 7)}/${randomUUID()}.${image.extension}`;
  await writePhotoFile(path.join(getPunchPhotosDir(), relative), image.bytes);
  return relative;
};

export const discardPunchPhoto = async (photoPath: string): Promise<void> => {
  const full = resolvePunchPhotoPath(photoPath);
  if (full) await unlink(full).catch(() => undefined);
};
