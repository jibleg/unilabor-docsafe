import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query, audit } = vi.hoisted(() => ({ query: vi.fn(), audit: vi.fn() }));
vi.mock('../../config/db', () => ({ default: { query } }));
vi.mock('./analytical-shared', () => ({ auditAnalytical: audit, buildUpdateSet: vi.fn() }));

import { deleteArea } from './catalog.service';

const AREA = { id: 9, name: 'Uroanálisis', sort_order: 50, is_active: true };

describe('eliminar un área', () => {
  beforeEach(() => {
    query.mockReset();
    audit.mockReset();
  });

  it('elimina la que nunca se usó y lo deja en la bitácora', async () => {
    query.mockResolvedValueOnce({ rows: [AREA] }).mockResolvedValueOnce({ rowCount: 1 });
    await expect(deleteArea(9, 'u1')).resolves.toEqual({ id: 9 });
    expect(audit).toHaveBeenCalledWith('u1', 'analytical_area_deleted', 'analytical_area', 9, { name: 'Uroanálisis' });
  });

  it('rechaza la que tiene analitos o registros mensuales', async () => {
    query.mockResolvedValueOnce({ rows: [AREA] }).mockResolvedValueOnce({ rowCount: 0 });
    await expect(deleteArea(9, 'u1')).rejects.toMatchObject({ code: 'ANALYTICAL_CONFLICT' });
    expect(audit).not.toHaveBeenCalled();
  });

  it('rechaza si le asignan un analito en ese momento', async () => {
    query.mockResolvedValueOnce({ rows: [AREA] }).mockRejectedValueOnce({ code: '23503' });
    await expect(deleteArea(9, 'u1')).rejects.toMatchObject({ code: 'ANALYTICAL_CONFLICT' });
  });

  it('avisa si el área no existe', async () => {
    query.mockResolvedValueOnce({ rows: [] });
    await expect(deleteArea(9, 'u1')).rejects.toMatchObject({ code: 'ANALYTICAL_NOT_FOUND' });
  });
});
