import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../config/db', () => ({ default: { query, connect: vi.fn() } }));
vi.mock('./module-access', async (original) => ({ ...(await original<object>()), modulePermissionsOf: vi.fn() }));

import { CLOSURE_SLOTS, SLOT_SPEC, type ClosureSlot } from './ana-reg-053.format';
import { listClosures, reopenClosure, signClosure } from './closure.service';
import { modulePermissionsOf } from './module-access';

const STATS = { area_id: 1, area_name: 'Hematología', analytes_total: 2, analytes_complete: 2, analytes_no_data: 0, open: 0, submitted: 0, closed: 0 };
const SIGNED: ClosureSlot[] = ['ELABORATED', 'REVIEWED'];

/** Cierre con las firmas previas a la casilla, puestas por otras personas. */
const before = (slot: ClosureSlot) => {
  const signatures = SIGNED.slice(0, CLOSURE_SLOTS.indexOf(slot)).map((s) => ({ slot: s, user_id: `otro-${s}`, signer_name: s, signer_title: '', signed_at: '' }));
  query.mockImplementation(async (sql: string) => {
    if (sql.includes('analytes_total')) return { rows: [STATS] };
    if (sql.includes('FROM analytical.monthly_closures c')) return { rows: signatures.length ? [{ id: 9, area_id: 1, version: 1, status: 'SIGNING', signatures }] : [] };
    return { rows: [] };
  });
};
const grant = (...codes: string[]) => vi.mocked(modulePermissionsOf).mockResolvedValue(new Set(codes));
const sign = (slot: ClosureSlot) =>
  signClosure('u1', { branch_id: 2, area_id: 1, month: '2026-10', slot, signer_title: 'x', signature: '' }, { ip: null, userAgent: null });

describe('permiso propio de cada firma del cierre', () => {
  beforeEach(() => void vi.clearAllMocks());

  it('cada casilla pide un permiso distinto', () => {
    expect(new Set(CLOSURE_SLOTS.map((slot) => SLOT_SPEC[slot].permission)).size).toBe(3);
  });

  it.each(CLOSURE_SLOTS)('%s: firma quien tiene ese permiso y nadie más', async (slot) => {
    before(slot);
    grant(SLOT_SPEC[slot].permission);
    expect((await listClosures('u1', 2, '2026-10'))[0]).toMatchObject({ next_slot: slot, can_sign: true });

    grant(...CLOSURE_SLOTS.filter((other) => other !== slot).map((other) => SLOT_SPEC[other].permission), 'ANALYTICAL.CATALOG.MANAGE', 'ANALYTICAL.RESULTS.REVIEW');
    expect((await listClosures('u1', 2, '2026-10'))[0]).toMatchObject({ next_slot: slot, can_sign: false });
    await expect(sign(slot)).rejects.toThrow(SLOT_SPEC[slot].label);
  });

  it('reabrir va con el permiso de «Aprobó»', async () => {
    before('APPROVED');
    grant(SLOT_SPEC.APPROVED.permission);
    expect((await listClosures('u1', 2, '2026-10'))[0]!.can_reopen).toBe(true);
    grant(SLOT_SPEC.ELABORATED.permission, SLOT_SPEC.REVIEWED.permission);
    expect((await listClosures('u1', 2, '2026-10'))[0]!.can_reopen).toBe(false);
    await expect(reopenClosure('u1', 9, 'motivo')).rejects.toThrow('Aprobó');
  });
});
