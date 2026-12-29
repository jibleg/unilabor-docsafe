import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query, send, loadBase, loadResults } = vi.hoisted(() => ({ query: vi.fn(), send: vi.fn(), loadBase: vi.fn(), loadResults: vi.fn() }));
vi.mock('../../config/db', () => ({ default: { query } }));
vi.mock('../notification.service', () => ({ sendEmailNotification: send }));
vi.mock('./capture.service', () => ({ loadBase, loadResults }));

import { captureReminderMail, isOnlyProgress, periodsDueSoon } from './reminder.rules';
import { processIndicatorReminders } from './reminder-scheduler.service';
import type { PeriodRule } from './rules';

const rule = (overrides: Partial<PeriodRule> = {}): PeriodRule => ({ frequency: 'MONTHLY', allow_progress: false, due_days: 10, start_month: '2026-01', ...overrides });
/** 08:00 en el centro de México (UTC−6). */
const at = (date: string) => new Date(`${date}T14:00:00Z`);

describe('periodos por vencer', () => {
  it('avisa desde 3 días antes hasta el último día', () => {
    expect(periodsDueSoon(rule(), at('2027-02-06'))).toEqual([]);
    expect(periodsDueSoon(rule(), at('2027-02-07'))).toEqual([{ period: '2027-01', due_date: '2027-02-10' }]);
    expect(periodsDueSoon(rule(), at('2027-02-10'))).toHaveLength(1);
    expect(periodsDueSoon(rule(), at('2027-02-11'))).toEqual([]);
  });

  it('usa la fecha local, no la UTC', () => {
    // 6 de febrero 20:00 en México; en UTC ya es 7.
    expect(periodsDueSoon(rule(), new Date('2027-02-07T02:00:00Z'))).toEqual([]);
  });

  it('con un plazo menor a 3 días espera a que termine el periodo', () => {
    const short = rule({ due_days: 2, allow_progress: true });
    expect(periodsDueSoon(short, at('2027-01-31'))).toEqual([]);
    expect(periodsDueSoon(short, at('2027-02-01'))).toEqual([{ period: '2027-01', due_date: '2027-02-02' }]);
  });

  it('cubre periodos del año anterior y omite los que no tienen límite o aún no se medían', () => {
    expect(periodsDueSoon(rule({ frequency: 'QUARTERLY' }), at('2027-01-08'))).toEqual([{ period: '2026-10', due_date: '2027-01-10' }]);
    expect(periodsDueSoon(rule({ frequency: 'ANNUAL', due_days: 365 }), at('2027-12-29'))).toEqual([{ period: '2026-01', due_date: '2027-12-31' }]);
    expect(periodsDueSoon(rule({ due_days: null }), at('2027-02-10'))).toEqual([]);
    expect(periodsDueSoon(rule({ start_month: '2027-02' }), at('2027-02-10'))).toEqual([]);
  });

  it('lo capturado antes de terminar el periodo es solo avance', () => {
    expect(isOnlyProgress(rule(), '2027-01', at('2027-01-31'))).toBe(true);
    expect(isOnlyProgress(rule(), '2027-01', at('2027-02-01'))).toBe(false);
  });
});

describe('correo', () => {
  it('lista los indicadores, primero el que vence antes', () => {
    const item = { branch_indicator_id: 1, number: 5, name: 'Quejas', frequency: 'MONTHLY' as const, branch_name: 'CIDE', period: '2027-01', due_date: '2027-02-10', only_progress: false };
    const mail = captureReminderMail('Ana', [item, { ...item, number: 2, name: 'Repeticiones', due_date: '2027-02-08', only_progress: true }]);
    expect(mail.subject).toBe('2 indicadores por capturar: el primero vence el 8 de febrero de 2027');
    expect(mail.body).toContain('• 5. Quejas (CIDE, enero 2027) — vence el 10 de febrero de 2027');
    expect(mail.body.indexOf('Repeticiones')).toBeLessThan(mail.body.indexOf('Quejas'));
    expect(mail.body).toContain('falta el dato final');
  });
});

describe('envío', () => {
  const base = (id: number) => ({ ...rule(), branch_indicator_id: id, number: id, name: `Indicador ${id}` });
  beforeEach(() => {
    vi.resetAllMocks();
    loadBase.mockResolvedValue([base(1), base(2), base(3)]);
    // El 3 ya tiene su dato final.
    loadResults.mockResolvedValue(new Map([['3|2027-01', { updated_at: at('2027-02-02') }]]));
  });
  const answer = (claimed: number[]) =>
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM quality_indicators.responsibles')) {
        return { rows: [1, 2].map((id) => ({ branch_indicator_id: id, branch_name: 'CIDE', user_id: 'u1', full_name: 'Ana', email: 'ana@x.mx' })) };
      }
      return { rows: sql.includes('INSERT') ? claimed.map((id) => ({ id: String(id), branch_indicator_id: id, period: '2027-01' })) : [] };
    });
  const updates = () => query.mock.calls.filter(([sql]) => String(sql).startsWith('UPDATE'));

  it('manda un solo correo por persona con lo que le falta', async () => {
    answer([1, 2]);
    send.mockResolvedValue(true);
    expect(await processIndicatorReminders(at('2027-02-07'))).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![2]).toContain('Indicador 2');
    expect(send.mock.calls[0]![2]).not.toContain('Indicador 3');
    expect(updates()).toHaveLength(1);
  });

  it('no repite lo ya avisado', async () => {
    answer([]);
    expect(await processIndicatorReminders(at('2027-02-08'))).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it('si el envío falla no lo marca como enviado', async () => {
    answer([1, 2]);
    send.mockResolvedValue(false);
    expect(await processIndicatorReminders(at('2027-02-07'))).toBe(0);
    expect(updates()).toHaveLength(0);
  });
});
