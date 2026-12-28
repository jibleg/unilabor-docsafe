import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../../config/db', () => ({ default: { query } }));

const { sendDesignedEmail } = vi.hoisted(() => ({ sendDesignedEmail: vi.fn() }));
vi.mock('../../email.service', async (original) => ({ ...(await original<typeof import('../../email.service')>()), sendDesignedEmail }));
const { loadYearSummaries } = vi.hoisted(() => ({ loadYearSummaries: vi.fn() }));
vi.mock('./year-summary.service', () => ({ loadYearSummaries }));
vi.mock('../../../utils/transaction', () => ({ withTransaction: (fn: (client: unknown) => unknown) => fn({ query }) }));

import { buildAccountingEmail, periodLabel } from './accounting-email';
import { generateAccountingReport, loadAccountingRows, semesterStart, sendAccountingReport } from './accounting.service';

describe('relación para Contabilidad', () => {
  beforeEach(() => {
    query.mockReset().mockResolvedValue({ rows: [] });
  });

  it('el semestre inicia el 1 de enero o el 1 de julio', () => {
    expect(['2027-01-01', '2027-06-30', '2027-07-01', '2027-12-31'].map(semesterStart)).toEqual(['2027-01-01', '2027-01-01', '2027-07-01', '2027-07-01']);
  });

  it('toma la primera vacación por colaborador desde el inicio del semestre', async () => {
    await loadAccountingRows('2027-02-16', '2027-02-28');
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('DISTINCT ON (e.id)');
    expect(params).toEqual(['2027-02-16', '2027-02-28', '2027-01-01']);
  });

  it('desglosa los días del semestre sin colectivos', async () => {
    query.mockResolvedValue({ rows: [{ employee_id: '5', full_name: 'Ana', folio: null }, { employee_id: '6', full_name: 'Baja', folio: null }] });
    loadYearSummaries.mockResolvedValue(new Map([[5, { semesters: [{ half: 1, used_days: 1 }, { half: 2, used_days: 6, pending_days: 1, available_days: 3, collective_days: 3 }] }]]));
    const [ana, baja] = await loadAccountingRows('2027-07-01', '2027-07-15');
    expect(ana).toMatchObject({ semester_days: 10, authorized_days: 6, requested_days: 1, unrequested_days: 3 });
    expect(baja).toMatchObject({ semester_days: null, unrequested_days: null });
  });

  it('ordena por nombre sin que afecten los acentos', async () => {
    query.mockResolvedValue({ rows: ['Zoe', 'Álvaro', 'Beatriz', 'Ana'].map((full_name, index) => ({ employee_id: String(index), full_name, folio: null })) });
    loadYearSummaries.mockResolvedValue(new Map());
    expect((await loadAccountingRows('2027-01-01', '2027-01-15')).map((row) => row.full_name)).toEqual(['Álvaro', 'Ana', 'Beatriz', 'Zoe']);
  });

  it('rechaza un periodo que cruza semestres sin guardar nada', async () => {
    await expect(generateAccountingReport('2027-06-16', '2027-07-15', 'u')).rejects.toThrow('mismo semestre');
    expect(query).not.toHaveBeenCalled();
  });
});

describe('correo a Contabilidad', () => {
  const row = { employee_code: 'AB', full_name: 'Ana <b>', branch_name: 'CENTRO', position: null, start_date: '2027-01-04', end_date: '2027-01-05', semester_days: 10, authorized_days: 6, requested_days: 1, unrequested_days: 3, folio: null };
  const report = { period_from: '2027-01-01', period_to: '2027-01-15', snapshot: [row], sent_at: null, sender: 'RH' };
  const updates = () => query.mock.calls.filter(([sql]) => String(sql).startsWith('UPDATE'));
  beforeEach(() => {
    query.mockReset().mockResolvedValue({ rows: [report] });
    sendDesignedEmail.mockReset().mockResolvedValue(true);
  });

  it('manda el Excel adjunto y registra el envío', async () => {
    await sendAccountingReport(1, 'c@example.com', '', 'u');
    expect(sendDesignedEmail.mock.calls[0]![3][0].filename).toBe('Vacaciones-Contabilidad-2027-01-01-2027-01-15.xlsx');
    expect(updates()).toHaveLength(1);
  });

  it('el Excel lleva fechas reales con formato DD/MM/AAAA', async () => {
    await sendAccountingReport(1, 'c@example.com', '', 'u');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(sendDesignedEmail.mock.calls[0]![3][0].content);
    const sheet = workbook.worksheets[0]!;
    expect(sheet.getCell('C2').value).toBe('Del 01/01/2027 al 15/01/2027 · 1 colaborador');
    expect(sheet.getCell('G5').value).toBe('DÍAS DEL SEMESTRE');
    expect(sheet.getCell('E6').value).toEqual(new Date('2027-01-04T00:00:00Z'));
    expect([sheet.getCell('E6').numFmt, sheet.getCell('F6').numFmt]).toEqual(['dd/mm/yyyy', 'dd/mm/yyyy']);
    for (const column of ['E', 'F', 'G', 'H', 'I', 'J']) {
      expect([5, 6].map((row) => sheet.getCell(`${column}${row}`).alignment?.horizontal)).toEqual(['center', 'center']);
    }
    expect(sheet.getCell('B6').alignment?.horizontal).toBe('left');
  });

  it('una relación sin colaboradores también genera su Excel', async () => {
    query.mockResolvedValue({ rows: [{ ...report, snapshot: [] }] });
    await sendAccountingReport(1, 'c@example.com', '', 'u');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(sendDesignedEmail.mock.calls[0]![3][0].content);
    expect(workbook.worksheets[0]!.getCell('A6').value).toContain('Ningún colaborador');
  });

  it('si el correo falla o está apagado, no lo marca como enviado', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    sendDesignedEmail.mockRejectedValueOnce(new Error('smtp')).mockResolvedValueOnce(false);
    await expect(sendAccountingReport(1, 'c@example.com', '', 'u')).rejects.toThrow('no se pudo enviar');
    await expect(sendAccountingReport(1, 'c@example.com', '', 'u')).rejects.toThrow('desactivado');
    expect(updates()).toHaveLength(0);
  });

  it('no manda una relación anterior al desglose de días', async () => {
    const { semester_days: _days, ...oldRow } = row;
    query.mockResolvedValue({ rows: [{ ...report, snapshot: [oldRow] }] });
    await expect(sendAccountingReport(1, 'c@example.com', '', 'u')).rejects.toThrow('versión anterior');
    expect(sendDesignedEmail).not.toHaveBeenCalled();
    expect(updates()).toHaveLength(0);
    expect(buildAccountingEmail({ ...report, rows: [oldRow as typeof row], message: '', sender: 'RH' }, null)).not.toContain('undefined');
  });

  it('no manda dos veces la misma relación', async () => {
    query.mockResolvedValue({ rows: [{ ...report, sent_at: new Date() }] });
    await expect(sendAccountingReport(1, 'c@example.com', '', 'u')).rejects.toThrow('ya se envió');
    expect(sendDesignedEmail).not.toHaveBeenCalled();
  });

  it('escapa los textos y resume las listas largas', () => {
    const html = buildAccountingEmail({ ...report, rows: Array(25).fill(row), message: '<script>', sender: 'RH' }, null);
    expect(html).not.toContain('<script>');
    expect(html).toContain('Ana &lt;b&gt;');
    expect(html).toContain('Y 5 más');
    expect(periodLabel('2027-01-16', '2027-02-15')).toBe('16 de enero al 15 de febrero de 2027');
  });
});
