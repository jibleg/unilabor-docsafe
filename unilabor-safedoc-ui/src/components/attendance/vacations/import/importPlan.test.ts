import { describe, expect, it } from 'vitest';
import type { ImportRow, VacationImportPreview } from '../../../../types/vacationImport';
import { buildPayload, buildPlan, countByLevel, type Decisions } from './importPlan';

const row = (row_number: number, status: ImportRow['status'], h1: number | null, h2: number | null, extra: Partial<ImportRow> = {}): ImportRow => ({
  row_number,
  name: `Colaborador ${row_number}`,
  email: `c${row_number}@unilabor.mx`,
  hire_date: null,
  raw: { total: '', holy_week: '', h1: '', h2: '' },
  values: { total: null, holy_week: -3, h1, h2 },
  holy_week_days: 3,
  difference: status === 'review' ? 1 : 0,
  employee: status === 'error' ? null : { id: row_number * 10, full_name: `Colaborador ${row_number}`, hire_date: null },
  issues:
    status === 'error'
      ? [{ level: 'error', field: 'total', code: 'not_a_number', message: 'Total días: «x» no es un número.' }]
      : status === 'review'
        ? [{ level: 'review', field: 'row', code: 'sum_mismatch', message: 'No cuadra' }]
        : [],
  status,
  ...extra,
});

const rows = [row(3, 'ok', 9, 10), row(4, 'review', 8, 10), row(5, 'error', null, 7), row(6, 'ok', 0, 0)];

describe('buildPlan', () => {
  it('sin decisiones: revision y error quedan pendientes', () => {
    const plan = buildPlan(rows, {});
    expect(plan.pending.map((item) => item.row_number)).toEqual([4, 5]);
    expect(plan.toImport.map((item) => item.row_number)).toEqual([3, 6]);
    expect(plan.totals).toEqual({ h1: 9, h2: 10, canRequestH1: 1, canRequestH2: 1 });
  });

  it('aceptar requiere motivo de al menos 5 caracteres; una fila con error no se puede aceptar', () => {
    const short: Decisions = { 4: { action: 'accept', reason: 'ok' }, 5: { action: 'accept', reason: 'Lo que sea' } };
    expect(buildPlan(rows, short).pending.map((item) => item.row_number)).toEqual([4, 5]);
    const decided: Decisions = { 4: { action: 'accept', reason: 'Acuerdo con RH' }, 5: { action: 'exclude' } };
    const plan = buildPlan(rows, decided);
    expect(plan.pending).toEqual([]);
    expect(plan.special.map((item) => item.row_number)).toEqual([4]);
    expect(plan.excluded.map((item) => item.row_number)).toEqual([5]);
    expect(plan.totals).toEqual({ h1: 17, h2: 20, canRequestH1: 2, canRequestH2: 2 });
  });
});

describe('buildPayload', () => {
  it('lleva el motivo del criterio especial y el motivo de cada exclusion', () => {
    const decisions: Decisions = { 4: { action: 'accept', reason: '  Acuerdo con RH ' }, 5: { action: 'exclude' } };
    const preview = { year: 2027, file_name: 'Vacaciones.xlsx' } as VacationImportPreview;
    const payload = buildPayload(preview, buildPlan(rows, decisions), decisions);
    expect(payload.rows).toEqual([
      { employee_id: 30, row_number: 3, free_h1: 9, free_h2: 10, special_reason: null },
      { employee_id: 40, row_number: 4, free_h1: 8, free_h2: 10, special_reason: 'Acuerdo con RH' },
      { employee_id: 60, row_number: 6, free_h1: 0, free_h2: 0, special_reason: null },
    ]);
    expect(payload.excluded).toEqual([
      { row_number: 5, name: 'Colaborador 5', email: 'c5@unilabor.mx', reason: 'Excluida por RH: Total días: «x» no es un número.' },
    ]);
  });
});

describe('countByLevel', () => {
  it('cuenta filas por nivel de observacion', () => {
    expect(countByLevel(rows)).toEqual({ error: 1, review: 1, warning: 0, info: 0 });
  });
});
