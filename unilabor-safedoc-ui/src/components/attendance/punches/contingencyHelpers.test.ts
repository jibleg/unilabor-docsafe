import { describe, expect, it } from 'vitest';
import { EMPTY_TIMES, toContingencyRows, validateContingency } from './contingencyHelpers';

describe('contingencia', () => {
  it('solo envia a quien tiene horas', () => {
    expect(toContingencyRows({ 1: EMPTY_TIMES, 2: { ...EMPTY_TIMES, in: '09:00' } })).toEqual([
      { employee_id: 2, in: '09:00', break_start: null, break_end: null, out: null },
    ]);
  });
  it('exige sucursal, fecha, motivo, hoja y horas', () => {
    const rows = toContingencyRows({ 2: { ...EMPTY_TIMES, in: '09:00' } });
    const ok = { branchId: '1', date: '2026-12-01', reason: 'Corte de luz', rows, file: new File(['x'], 'hoja.pdf') };
    expect(validateContingency(ok)).toBeNull();
    expect(validateContingency({ ...ok, branchId: '' })).toMatch(/sucursal/);
    expect(validateContingency({ ...ok, date: '' })).toMatch(/fecha/);
    expect(validateContingency({ ...ok, reason: 'luz' })).toMatch(/motivo/);
    expect(validateContingency({ ...ok, file: null })).toMatch(/hoja/);
    expect(validateContingency({ ...ok, rows: [] })).toMatch(/horas/);
  });
});
