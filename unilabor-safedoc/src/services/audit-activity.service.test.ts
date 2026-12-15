import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
vi.mock('../config/db', () => ({ default: { query } }));

import { auditActivityQuerySchema } from '../schemas/audit.schema';
import { listAuditActivity } from './audit-activity.service';

const USER = '11111111-1111-4111-8111-111111111111';

describe('auditActivityQuerySchema', () => {
  it('acepta el mismo día y rechaza fechas al revés, inexistentes o un colaborador que no es uuid', () => {
    const ok = (input: unknown) => auditActivityQuerySchema.safeParse(input).success;
    expect(ok({ from: '2026-12-15', to: '2026-12-15' })).toBe(true);
    expect(ok({ from: '2026-12-16', to: '2026-12-15' })).toBe(false);
    expect(ok({ from: '2026-02-30', to: '2026-12-15' })).toBe(false);
    expect(ok({ from: '2026-12-15', to: '2026-12-15', user_id: '1 OR 1=1' })).toBe(false);
    expect(ok({})).toBe(false);
    expect(ok({ from: '2026-12-15', to: '2026-12-15', module_code: 'RH', employee_id: '7' })).toBe(true);
    expect(ok({ from: '2026-12-15', to: '2026-12-15', module_code: 'OTRO' })).toBe(false);
    expect(ok({ from: '2026-12-15', to: '2026-12-15', employee_id: 'x' })).toBe(false);
  });
});

describe('listAuditActivity', () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValueOnce({ rows: [{ id: 1 }] }).mockResolvedValueOnce({ rows: [{ total: 51 }] });
  });

  it('filtra por día de México y pagina en la base', async () => {
    const result = await listAuditActivity({ from: '2026-12-15', to: '2026-12-15', page: '2', limit: '50' });
    expect(query.mock.calls[0]![1]).toEqual(['2026-12-15', '2026-12-15', 'America/Mexico_City', 50, 50]);
    expect(query.mock.calls[1]![1]).toEqual(['2026-12-15', '2026-12-15', 'America/Mexico_City']);
    expect(result.pagination).toEqual({ page: 2, limit: 50, total: 51, totalPages: 2 });
  });

  it('en RH filtra por módulo y por expediente antes de paginar', async () => {
    await listAuditActivity({ from: '2026-12-15', to: '2026-12-15', employee_id: 7, module_code: 'RH' });
    for (const [sql] of query.mock.calls) {
      expect(sql).toContain('l.employee_id = $4');
      expect(sql).toContain('l.module_code = $5::text');
    }
    expect(query.mock.calls[0]![1]).toEqual(['2026-12-15', '2026-12-15', 'America/Mexico_City', 7, 'RH', 50, 0]);
  });

  it('con colaborador, la lista y el conteo usan el mismo filtro', async () => {
    await listAuditActivity({ from: '2026-12-01', to: '2026-12-15', user_id: USER });
    expect(query.mock.calls[0]![0]).toContain('l.user_id = $4::uuid');
    expect(query.mock.calls[1]![0]).toContain('l.user_id = $4::uuid');
    expect(query.mock.calls[0]![1]).toEqual(['2026-12-01', '2026-12-15', 'America/Mexico_City', USER, 50, 0]);
  });
});
