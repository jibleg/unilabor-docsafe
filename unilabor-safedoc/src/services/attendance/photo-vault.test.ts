import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decryptPhoto, encryptPhoto, encryptStoredPhotos, isEncryptedPhoto, readPhotoFile, writePhotoFile } from './photo-vault';
import { punchReviewReason } from './punch-mapping';

const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(500).fill(7)]);

describe('fotos cifradas', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'fotos-'));
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  it('en disco queda cifrada y se lee igual', async () => {
    const full = path.join(dir, '7', 'a.jpg');
    await writePhotoFile(full, photo);
    const stored = await readFile(full);
    expect(isEncryptedPhoto(stored)).toBe(true);
    expect(stored.includes(photo.subarray(0, 50))).toBe(false);
    expect(await readPhotoFile(full)).toEqual(photo);
    expect(await readPhotoFile(path.join(dir, 'no-existe.jpg'))).toBeNull();
  });

  it('detecta un archivo alterado', () => {
    const stored = encryptPhoto(photo);
    stored[stored.length - 1]! ^= 1;
    expect(() => decryptPhoto(stored)).toThrow(/descifrar/);
  });

  it('definir la llave despues no deja ilegible lo anterior', () => {
    vi.stubEnv('ATTENDANCE_PHOTO_KEY', '');
    const before = encryptPhoto(photo);
    vi.stubEnv('ATTENDANCE_PHOTO_KEY', 'una llave propia');
    expect(decryptPhoto(before)).toEqual(photo);
    expect(decryptPhoto(encryptPhoto(photo))).toEqual(photo);
  });

  it('cifra una sola vez las fotos anteriores y no toca otros archivos', async () => {
    await writeFile(path.join(dir, 'vieja.jpg'), photo);
    await writeFile(path.join(dir, 'nota.txt'), 'hola');
    expect(await readPhotoFile(path.join(dir, 'vieja.jpg'))).toEqual(photo);
    expect(await encryptStoredPhotos(dir)).toBe(1);
    expect(await encryptStoredPhotos(dir)).toBe(0);
    expect(await readPhotoFile(path.join(dir, 'vieja.jpg'))).toEqual(photo);
    expect((await readdir(dir)).sort()).toEqual(['nota.txt', 'vieja.jpg']);
    expect(await encryptStoredPhotos(path.join(dir, 'no-existe'))).toBe(0);
  });
});

describe('revision por metodo', () => {
  const ok = { needsReview: false, reason: null };
  it('tarjeta y PIN van a revision; rostro, huella y otros no', () => {
    expect(punchReviewReason('card', ok)).toMatch(/tarjeta o PIN/);
    expect(punchReviewReason('pin', ok)).toMatch(/tarjeta o PIN/);
    for (const method of ['face', 'fingerprint', 'other']) expect(punchReviewReason(method, ok)).toBeNull();
    expect(punchReviewReason('face', { needsReview: true, reason: 'desfase' })).toBe('desfase');
  });
});
