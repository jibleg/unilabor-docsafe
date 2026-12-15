import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { BoardItem } from './board.service';
import { accumulate, periodsOfYear } from './rules';
import { buildSheetPdf, periodCode, periodStateText, yearTargets } from './sheet-pdf';

const item = (changes: Partial<BoardItem> = {}, values: Array<[number, number] | null> = []): BoardItem =>
  ({
    number: 4, name: '% de pacientes con dobles piquetes', process: 'Preexamen', objective: 'Disminuir', formula: '(a / b) x 100', direction: 'LOWER',
    frequency: 'MONTHLY', kind: 'PERCENT', unit: '%', responsible_label: 'Coordinador', data_source: 'Bitácora', capture_notes: '', numerator_label: 'Piquetes',
    denominator_label: 'Pacientes', yellow_from: 90, accumulated: null,
    periods: periodsOfYear(changes.frequency ?? 'MONTHLY', 2026).map((period, i) => ({
      period, state: 'OPEN', in_progress: false, due_date: null, target: i < 10 ? 3 : 2, light: values[i] ? 'GREEN' : null, compliance: null, unlock: null,
      result: values[i] ? { numerator: values[i][0], denominator: values[i][1], value: 2, notes: 'Nota ≥ 1', version: 1 } : null,
    })),
    ...changes,
  }) as unknown as BoardItem;

describe('acumulado del año', () => {
  const rule = { kind: 'AVERAGE', direction: 'LOWER', frequency: 'MONTHLY', yellow_from: 90 } as const;
  it('suma numeradores y denominadores (quejas 2026: 45 días entre 4)', () => {
    const captured = [25, 7, 6, 7].map((numerator) => ({ numerator, denominator: 1, target: 10 }));
    expect(accumulate(rule, captured)).toMatchObject({ numerator: 45, denominator: 4, value: 11.3, target: 10, light: 'RED' });
  });
  it('sin capturas no hay acumulado y usa la última meta', () => {
    expect(accumulate(rule, [])).toBeNull();
    expect(accumulate(rule, [{ numerator: 8, denominator: 1, target: 10 }, { numerator: 8, denominator: 1, target: 5 }])).toMatchObject({ target: 5, light: 'RED' });
  });
  it('varios conteos se suman sin compararse con la meta de un periodo', () => {
    const count = [{ numerator: 2, denominator: null, target: 3 }, { numerator: 2, denominator: null, target: 3 }];
    expect(accumulate({ ...rule, kind: 'COUNT' }, count)).toMatchObject({ value: 4, denominator: null, light: null });
    expect(accumulate({ ...rule, kind: 'COUNT', direction: 'HIGHER', frequency: 'ANNUAL' }, count.slice(0, 1))).toMatchObject({ target: 3, light: 'RED' });
  });
});

describe('ficha en PDF', () => {
  it('nombra los periodos como el Excel', () => {
    expect(periodCode({ frequency: 'MONTHLY' }, '2026-09')).toBe('SEP');
    expect(periodCode({ frequency: 'QUARTERLY' }, '2026-07')).toBe('T3');
    expect(periodCode({ frequency: 'ANNUAL' }, '2026-01')).toBe('AÑO');
  });
  it('dice desde cuándo aplicó cada meta', () => {
    expect(yearTargets(item())).toBe('Menor o igual a 3 % desde ENE; Menor o igual a 2 % desde NOV');
  });
  it('distingue lo que falta de lo que aún no toca', () => {
    const [period] = item().periods;
    expect(periodStateText(period!)).toBe('SIN CAPTURA');
    expect(periodStateText({ ...period!, state: 'FUTURE' })).toBe('');
    expect(periodStateText({ ...period!, state: 'BEFORE_START' })).toBe('NO SE MEDÍA');
  });
  it('una página vertical por indicador, también sin datos o con un solo periodo', async () => {
    const pdf = await buildSheetPdf({
      branch_name: 'UNILABOR CENTRO', year: 2026, generatedAt: new Date('2026-12-15T10:00:00Z'),
      items: [item({}, [[18, 992], null, [26, 865]]), item(), item({ frequency: 'ANNUAL', kind: 'COUNT', unit: '', denominator_label: null }, [[4, 0]])],
    });
    const pages = (await PDFDocument.load(pdf)).getPages();
    expect(pages).toHaveLength(3);
    expect(pages[0]!.getSize()).toEqual({ width: 612, height: 792 });
  });
});
