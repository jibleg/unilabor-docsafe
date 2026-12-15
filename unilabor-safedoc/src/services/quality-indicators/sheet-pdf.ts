import { monthNameEs } from '../analytical/analytical-shared';
import { createFormPdfKit, drawFormHeader, FORM_BOTTOM, FORM_COLORS, FORM_MARGIN, type FormPdfKit, type Rgb } from '../rh-form-pdf.kit';
import type { BoardItem } from './board.service';
import type { PeriodItem } from './capture.service';
import type { Light } from './rules';

/** PDF de la «Ficha del indicador» (SGC-REG-023), en carta vertical como la hoja del Excel: una página por indicador. */

/** Encabezado del documento controlado; si Calidad emite una revisión nueva, se actualiza aquí. */
export const SGC_REG_023 = {
  code: 'SGC-REG-023',
  title: 'FICHA DEL INDICADOR',
  valid_from: '30/07/2026',
  revision_label: '1 (Uno)',
} as const;

export interface SheetPdfInput {
  branch_name: string;
  year: number;
  items: BoardItem[];
  generatedAt: Date;
}

const FREQUENCY = { MONTHLY: 'Mensual', QUARTERLY: 'Trimestral', ANNUAL: 'Anual' } as const;
const LIGHTS: Record<Light, { label: string; fill: Rgb; text: Rgb }> = {
  GREEN: { label: 'META CUMPLIDA', fill: FORM_COLORS.GREEN, text: FORM_COLORS.GREEN_TEXT },
  YELLOW: { label: 'CERCA DE LA META', fill: FORM_COLORS.YELLOW, text: FORM_COLORS.AMBER_TEXT },
  RED: { label: 'META NO CUMPLIDA', fill: FORM_COLORS.RED, text: FORM_COLORS.RED_TEXT },
};

const number = (value: number, min = 0, max = 2) => value.toLocaleString('es-MX', { minimumFractionDigits: min, maximumFractionDigits: max });
const withUnit = (item: BoardItem, text: string) => (item.unit ? `${text} ${item.unit}` : text);

const resultText = (item: BoardItem, value: number | null): string =>
  value === null ? 'Sin casos' : withUnit(item, number(value, item.kind === 'COUNT' ? 0 : 1, 1));

/** Con palabras: los signos «≥» y «≤» no existen en la tipografía del PDF. */
const targetText = (item: BoardItem, target: number | null): string =>
  target === null ? 'Sin meta' : `${item.direction === 'HIGHER' ? 'Mayor o igual a' : 'Menor o igual a'} ${withUnit(item, number(target))}`;

/** ENE a DIC, T1 a T4 o AÑO, como en el Excel. */
export const periodCode = (item: Pick<BoardItem, 'frequency'>, period: string): string => {
  if (item.frequency === 'ANNUAL') return 'AÑO';
  if (item.frequency === 'QUARTERLY') return `T${(Number(period.slice(5)) - 1) / 3 + 1}`;
  return monthNameEs(period).slice(0, 3).toUpperCase();
};

/** Meta del año; si cambió, cada una con el periodo desde el que aplicó. */
export const yearTargets = (item: BoardItem): string => {
  const changes = item.periods.filter((period, i, all) => period.state !== 'BEFORE_START' && (i === 0 || all[i - 1]!.target !== period.target || all[i - 1]!.state === 'BEFORE_START'));
  const distinct = new Set(changes.map((period) => period.target));
  if (distinct.size <= 1) return targetText(item, changes[0]?.target ?? item.periods.at(-1)?.target ?? null);
  return changes.map((period) => `${targetText(item, period.target)} desde ${periodCode(item, period.period)}`).join('; ');
};

export const periodStateText = (period: PeriodItem): string => {
  if (period.result) return `${period.light ? LIGHTS[period.light].label : 'SIN EVALUAR'}${period.in_progress ? ' (AVANCE)' : ''}`;
  if (period.state === 'BEFORE_START') return 'NO SE MEDÍA';
  return period.state === 'FUTURE' || period.in_progress ? '' : 'SIN CAPTURA';
};

const LABEL_W = 110;
const TEXT_SIZE = 7.5;

/** Renglón «concepto | contenido» que crece con el texto. */
const drawFact = (kit: FormPdfKit, label: string, value: string, bold = false) => {
  const font = bold ? kit.bold : kit.regular;
  const lines = kit.wrap(value, font, TEXT_SIZE, kit.contentW - LABEL_W - 5).length;
  const h = Math.max(15, lines * (TEXT_SIZE + 1.2) + 5);
  kit.box(FORM_MARGIN, kit.y(), LABEL_W, h, FORM_COLORS.BLUE_SOFT);
  kit.cell(label, FORM_MARGIN, kit.y(), LABEL_W, h, { font: kit.bold, size: 7, align: 'left', color: FORM_COLORS.NAVY });
  kit.box(FORM_MARGIN + LABEL_W, kit.y(), kit.contentW - LABEL_W, h);
  kit.cell(value || '-', FORM_MARGIN + LABEL_W, kit.y(), kit.contentW - LABEL_W, h, { font, size: TEXT_SIZE, align: 'left', maxLines: Math.max(lines, 1) });
  kit.advance(h);
};

const COLUMNS = [60, 75, 80, 75, 130, 120];
const ROW_H = 14;

const drawRow = (kit: FormPdfKit, values: string[], options: { head?: boolean; bold?: boolean; light?: Light | null } = {}) => {
  let x = FORM_MARGIN;
  values.forEach((value, i) => {
    const w = (COLUMNS[i]! * kit.contentW) / 540;
    if (options.head) kit.band(value, x, kit.y(), w, ROW_H + 2);
    else {
      const light = i === values.length - 1 && options.light ? LIGHTS[options.light] : null;
      kit.box(x, kit.y(), w, ROW_H, light?.fill ?? (options.bold ? FORM_COLORS.GRAY_SOFT : undefined));
      kit.cell(value, x, kit.y(), w, ROW_H, { size: 7.5, maxLines: 1, font: options.bold || light ? kit.bold : kit.regular, ...(light ? { color: light.text } : {}) });
    }
    x += w;
  });
  kit.advance(options.head ? ROW_H + 2 : ROW_H);
};

const amount = (value: number | null | undefined) => (value === null || value === undefined ? '' : number(value));

const drawPeriods = (kit: FormPdfKit, item: BoardItem) => {
  drawRow(kit, ['PERIODO', 'NUMERADOR', 'DENOMINADOR', 'RESULTADO', 'META', 'ESTADO'], { head: true });
  for (const period of item.periods) {
    const { result } = period;
    drawRow(
      kit,
      [
        periodCode(item, period.period),
        amount(result?.numerator),
        item.kind === 'COUNT' ? 'No aplica' : amount(result?.denominator),
        result ? resultText(item, result.value) : '',
        targetText(item, period.target),
        periodStateText(period),
      ],
      { light: result ? period.light : null },
    );
  }
  const total = item.accumulated;
  if (total && item.frequency !== 'ANNUAL') {
    drawRow(
      kit,
      [
        'ACUMULADO',
        amount(total.numerator),
        item.kind === 'COUNT' ? 'No aplica' : amount(total.denominator),
        resultText(item, total.value),
        total.target === null ? '-' : targetText(item, total.target),
        total.light ? LIGHTS[total.light].label : '',
      ],
      { bold: true, light: total.light },
    );
  }
};

const CHART_H = 150;
const PLOT = { left: 34, right: 14, top: 18, bottom: 16 };

/** Paso redondo (1, 2 o 5 por potencia de 10) para unas cuatro marcas. */
const niceStep = (span: number): number => {
  const raw = span / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5].find((factor) => factor * power >= raw) ?? 10) * power;
};

/** Resultado por periodo (línea continua) contra la meta de cada uno (línea discontinua). */
const drawChart = (kit: FormPdfKit, item: BoardItem) => {
  const bandH = 15;
  if (kit.y() - bandH - CHART_H < FORM_BOTTOM) kit.newPage();
  kit.band('SEGUIMIENTO CONTRA LA META (línea discontinua)', FORM_MARGIN, kit.y(), kit.contentW, bandH);
  kit.advance(bandH);
  const top = kit.y();
  const page = kit.page();
  kit.box(FORM_MARGIN, top, kit.contentW, CHART_H);
  kit.advance(CHART_H);

  const values = item.periods.map((period) => period.result?.value ?? null);
  const targets = item.periods.map((period) => period.target);
  const all = [...values, ...targets].filter((value): value is number => value !== null);
  if (!values.some((value) => value !== null)) {
    kit.cell('Sin resultados capturados en el año.', FORM_MARGIN, top, kit.contentW, CHART_H, { size: 8, color: FORM_COLORS.MUTED });
    return;
  }
  const low = Math.min(...all);
  const high = Math.max(...all);
  const margin = (high - low || Math.abs(high) || 1) * 0.15;
  const min = low - margin < 0 ? 0 : low - margin;
  const max = high + margin;
  const x0 = FORM_MARGIN + PLOT.left;
  const plotW = kit.contentW - PLOT.left - PLOT.right;
  const plotH = CHART_H - PLOT.top - PLOT.bottom;
  const slot = plotW / item.periods.length;
  const x = (i: number) => x0 + slot * (i + 0.5);
  const y = (value: number) => top - PLOT.top - ((max - value) * plotH) / (max - min);
  const text = (value: string, cx: number, baseline: number, size: number, options: { bold?: boolean; align?: 'center' | 'right'; color?: Rgb } = {}) => {
    const font = options.bold ? kit.bold : kit.regular;
    const w = kit.widthOf(value, font, size);
    page.drawText(kit.safe(value), { x: options.align === 'right' ? cx - w : cx - w / 2, y: baseline, size, font, color: options.color ?? FORM_COLORS.INK });
  };

  const step = niceStep(max - min);
  for (let k = Math.ceil(min / step - 1e-9); k * step <= max + 1e-9; k += 1) {
    const tick = Number((k * step).toFixed(6));
    // Donde pasa la meta no va guía: taparía la línea discontinua.
    if (!targets.includes(tick)) page.drawLine({ start: { x: x0, y: y(tick) }, end: { x: x0 + plotW, y: y(tick) }, thickness: 0.4, color: FORM_COLORS.GRAY });
    text(number(tick, 0, 3), x0 - 4, y(tick) - 2, 6, { align: 'right', color: FORM_COLORS.MUTED });
  }
  if (item.unit) text(item.unit, x0 - 4, top - 10, 6, { align: 'right', color: FORM_COLORS.MUTED });

  targets.forEach((target, i) => {
    if (target === null || item.periods[i]!.state === 'BEFORE_START') return;
    page.drawLine({ start: { x: x0 + slot * i, y: y(target) }, end: { x: x0 + slot * (i + 1), y: y(target) }, thickness: 1.1, color: FORM_COLORS.AMBER_TEXT, dashArray: [4, 3] });
  });
  values.forEach((value, i) => {
    const before = values[i - 1];
    // Un periodo sin dato corta la línea.
    if (value === null || before === null || before === undefined) return;
    page.drawLine({ start: { x: x(i - 1), y: y(before) }, end: { x: x(i), y: y(value) }, thickness: 1.6, color: FORM_COLORS.NAVY });
  });
  values.forEach((value, i) => {
    text(periodCode(item, item.periods[i]!.period), x(i), top - CHART_H + 5, 6.5, { color: FORM_COLORS.GRAY_TEXT });
    if (value === null) return;
    page.drawCircle({ x: x(i), y: y(value), size: 2.8, color: FORM_COLORS.NAVY, borderColor: FORM_COLORS.WHITE, borderWidth: 1 });
    // La cifra va del lado libre: arriba en las crestas y abajo en los valles, salvo que ahí pase la meta.
    const near = [values[i - 1], values[i + 1]].filter((other): other is number => other !== null && other !== undefined);
    let above = !near.length || value >= near.reduce((sum, other) => sum + other, 0) / near.length;
    const gap = targets[i] === null ? null : y(targets[i]!) - y(value);
    if (gap !== null && Math.abs(gap) < 14 && gap !== 0) above = gap < 0;
    text(number(value, item.kind === 'COUNT' ? 0 : 1, 1), x(i), above ? y(value) + 5 : y(value) - 10, 6.5, { bold: true });
  });
};

const drawNotes = (kit: FormPdfKit, item: BoardItem) => {
  const notes = item.periods.filter((period) => period.result?.notes);
  if (!notes.length) return;
  kit.advance(8);
  if (kit.y() - 30 < FORM_BOTTOM) kit.newPage();
  kit.band('OBSERVACIONES', FORM_MARGIN, kit.y(), kit.contentW, 14);
  kit.advance(18);
  for (const period of notes) {
    const lines = kit.wrap(`${periodCode(item, period.period)}: ${period.result!.notes!.replace(/\n\s*\n/g, '\n')}`, kit.regular, TEXT_SIZE, kit.contentW - 6);
    for (const line of lines) {
      if (kit.y() - 10 < FORM_BOTTOM) kit.newPage();
      kit.page().drawText(kit.safe(line), { x: FORM_MARGIN + 3, y: kit.y() - TEXT_SIZE, size: TEXT_SIZE, font: kit.regular, color: FORM_COLORS.INK });
      kit.advance(TEXT_SIZE + 2);
    }
    kit.advance(3);
  }
};

const drawSheet = (kit: FormPdfKit, input: SheetPdfInput, item: BoardItem) => {
  drawFormHeader(kit, SGC_REG_023, 95, 75, 70);
  const bandH = 22;
  kit.band('INDICADOR', FORM_MARGIN, kit.y(), LABEL_W, bandH, 8);
  kit.box(FORM_MARGIN + LABEL_W, kit.y(), kit.contentW - LABEL_W, bandH);
  kit.cell(`${item.number}. ${item.name}`, FORM_MARGIN + LABEL_W, kit.y(), kit.contentW - LABEL_W, bandH, { font: kit.bold, size: 9.5, align: 'left' });
  kit.advance(bandH + 6);

  drawFact(kit, 'Unidad y ejercicio', `${input.branch_name} - ${input.year}`, true);
  drawFact(kit, 'Proceso', item.process);
  drawFact(kit, 'Objetivo de calidad', item.objective);
  drawFact(kit, 'Fórmula de cálculo', item.formula);
  drawFact(kit, 'Sentido de la meta', item.direction === 'HIGHER' ? 'Mayor es mejor' : 'Menor es mejor');
  drawFact(kit, 'Frecuencia', FREQUENCY[item.frequency]);
  drawFact(kit, 'Responsable del seguimiento', item.responsible_label);
  drawFact(kit, 'Fuente de los datos', item.data_source);
  drawFact(kit, 'Cómo se captura', item.capture_notes);
  drawFact(kit, 'Qué va en el numerador', item.numerator_label);
  drawFact(kit, 'Qué va en el denominador', item.denominator_label ?? 'No aplica');
  drawFact(kit, 'Meta', yearTargets(item), true);
  kit.advance(8);
  drawPeriods(kit, item);
  kit.advance(8);
  drawChart(kit, item);
  drawNotes(kit, item);
};

export const buildSheetPdf = async (input: SheetPdfInput): Promise<Buffer> => {
  const kit = await createFormPdfKit(`${SGC_REG_023.code} ${input.branch_name} ${input.year}`, 'portrait');
  input.items.forEach((item, index) => {
    if (index) kit.newPage();
    drawSheet(kit, input, item);
  });
  kit.footer(SGC_REG_023.code, input.generatedAt);
  return Buffer.from(await kit.doc.save());
};
