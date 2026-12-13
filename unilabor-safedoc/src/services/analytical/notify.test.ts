import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/db', () => ({ default: { query: vi.fn() } }));

import { diffValues } from './capture-history.service';
import { captureDueMail, followupReturnedMail, weeklyDigestMail, type FollowupMailRef } from './notify-messages';
import { nextSlot } from './notify.service';
import { buildDigests, captureReminderMonth, digestKey } from './reminder-scheduler.service';

const followup = (overrides: Partial<FollowupMailRef> = {}): FollowupMailRef => ({
  id: 1,
  analyte_name: 'Glucosa',
  branch_name: 'CIDE',
  month: '2026-10',
  level: 2,
  kind: 'REVIEW',
  alert_message: 'Tendencia del IS',
  ...overrides,
});

const person = (id: string) => ({ user_id: id, full_name: `Usuario ${id}`, email: `${id}@x.mx` });

describe('historial de correcciones', () => {
  it('solo reporta los campos que cambiaron, en el orden de la rejilla', () => {
    const fields = diffValues(
      { cv: 1.2, mean: 100, group_mean: 98, mean_source: 'PEER_MONTH', group_n: 120, lot: 'A1', notes: null },
      { cv: 1.25, mean: 100, group_mean: 98, mean_source: 'PEER_CUMULATIVE', group_n: 120, lot: 'A1', notes: '' },
    );
    expect(fields).toEqual([
      { field: 'cv', before: 1.2, after: 1.25 },
      { field: 'mean_source', before: 'PEER_MONTH', after: 'PEER_CUMULATIVE' },
    ]);
  });

  it('no confunde un numero guardado como texto con un cambio', () => {
    expect(diffValues({ cv: '1.50', group_n: '100' }, { cv: 1.5, group_n: 100 })).toEqual([]);
  });
});

describe('textos de los avisos', () => {
  it('el devuelto lleva la nota del revisor y el mes en letra', () => {
    const mail = followupReturnedMail('Ana', followup(), 'Víctor', 'Falta la causa');
    expect(mail.subject).toBe('Seguimiento devuelto: Glucosa octubre 2026');
    expect(mail.body).toContain('Nota del revisor: Falta la causa');
    expect(mail.body).toContain('Glucosa (CIDE, octubre 2026 · nivel 2)');
  });

  it('el recordatorio de captura lista los niveles faltantes', () => {
    const mail = captureDueMail('Ana', '2026-11', [{ analyte_name: 'Urea', branch_name: 'CIDE', captured: 1, level_count: 2 }]);
    expect(mail.subject).toBe('Captura pendiente de noviembre 2026: 1 analito(s)');
    expect(mail.body).toContain('• Urea (CIDE) — 1 de 2 niveles capturados');
  });

  it('el resumen semanal omite las secciones vacias', () => {
    const mail = weeklyDigestMail('Ana', { toFill: [followup()], toReview: [], toSign: [] });
    expect(mail.subject).toBe('Pendientes de desempeño analítico: 1');
    expect(mail.body).toContain('Seguimientos por llenar (1)');
    expect(mail.body).not.toContain('por revisar');
  });
});

describe('calendario de recordatorios', () => {
  it('la captura del mes anterior se recuerda desde el dia configurado', () => {
    expect(captureReminderMonth(new Date(2026, 11, 4), 5)).toBeNull();
    expect(captureReminderMonth(new Date(2026, 11, 5), 5)).toBe('2026-11');
    expect(captureReminderMonth(new Date(2027, 0, 20), 5)).toBe('2026-12');
  });

  it('el resumen sale solo el dia de la semana indicado', () => {
    expect(digestKey(new Date(2026, 11, 14), 1)).toBe('2026-12-14'); // lunes
    expect(digestKey(new Date(2026, 11, 15), 1)).toBeNull();
  });

  it('orden de firmas', () => {
    expect(nextSlot('ELABORATED')).toBe('REVIEWED');
    expect(nextSlot('REVIEWED')).toBe('APPROVED');
    expect(nextSlot('APPROVED')).toBeNull();
  });
});

describe('resumen por usuario', () => {
  it('reparte pendientes por quimico asignado, revisor y firmante', () => {
    const digests = buildDigests({
      followups: [
        { ...followup({ id: 1 }), branch_analyte_id: 10, status: 'OPEN' },
        { ...followup({ id: 2, analyte_name: 'Urea' }), branch_analyte_id: 11, status: 'OPEN' },
        { ...followup({ id: 3 }), branch_analyte_id: 10, status: 'SUBMITTED' },
      ],
      analysts: [{ ...person('q1'), branch_analyte_id: 10 }],
      reviewers: [person('rev')],
      closures: [{ branch_name: 'CIDE', area_name: 'Química Clínica', month: '2026-11', version: 1, slot: 'APPROVED' }],
      signersBySlot: { APPROVED: [person('dg')] },
    });
    expect(digests.get('q1')!.digest.toFill.map((f) => f.id)).toEqual([1]);
    expect(digests.get('rev')!.digest.toReview.map((f) => f.id)).toEqual([3]);
    expect(digests.get('dg')!.digest.toSign).toHaveLength(1);
    expect(digests.size).toBe(3);
  });
});
