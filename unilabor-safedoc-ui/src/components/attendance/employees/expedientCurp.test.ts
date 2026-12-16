import { describe, expect, it, vi } from 'vitest';
import { downloadExpedientCurp } from './expedientCurp';

const get = vi.hoisted(() => vi.fn());
vi.mock('../../../api/axios', () => ({ default: { get } }));

describe('constancia del expediente', () => {
  it.each([[404, 'no está en el servidor'], [403, 'No tienes acceso'], [500, 'No se pudo abrir']])('explica el error %s', async (status, text) => {
    get.mockRejectedValueOnce({ message: `Request failed with status code ${status}`, response: { status } });
    await expect(downloadExpedientCurp(1)).rejects.toThrow(text);
  });
});
