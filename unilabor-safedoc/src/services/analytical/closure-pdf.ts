import { degrees, rgb } from 'pdf-lib';
import {
  FORM_BOTTOM,
  FORM_COLORS,
  FORM_CONTENT_W,
  FORM_MARGIN,
  FORM_PAGE_H,
  FORM_PAGE_W,
  columnLayout,
  createFormPdfKit,
  drawFormHeader,
  drawFormSignatures,
  type CapturedFormSigner,
  type FormPdfKit,
} from '../rh-form-pdf.kit';
import { ANA_REG_053, CLOSURE_SLOTS, SLOT_SPEC, type ClosureSlot } from './ana-reg-053.format';
import { monthNameEs } from './analytical-shared';
import type { SheetItem } from './capture.service';
import { sigmaLabel, type Conclusion, type Indicators } from './performance-calc';

/**
 * PDF del ANA-REG-053 de una sede, area y mes: hoja por nivel y hoja
 * unificada (como las dos pestanas del Excel) y banda de firmas. Sin las tres
 * firmas sale como vista previa con marca de agua.
 */

export interface ClosurePdfSignature {
  slot: ClosureSlot;
  signer_name: string;
  signer_title: string;
  signed_at: string;
  png: Buffer | null;
}

export interface ClosurePdfInput {
  branch_name: string;
  area_name: string;
  /** AAAA-MM */
  month: string;
  version: number | null;
  items: SheetItem[];
  signatures: ClosurePdfSignature[];
  draft: boolean;
  generatedAt: Date;
}

const ALERT_SHORT: Record<string, string> = {
  LEVEL_OUT: 'fuera de criterio',
  LEVEL_SIGMA_BELOW_4: 'sigma < 4',
  SIGMA_BELOW_4: 'sigma unificada < 4',
  RULE_CHANGED: 'cambio de regla',
  TREND: 'tendencia',
};
const STATUS_SHORT: Record<string, string> = { OPEN: 'pendiente', SUBMITTED: 'en revisión', CLOSED: 'atendida' };

const f2 = (value: number | null | undefined) => (value === null || value === undefined || !Number.isFinite(value) ? '—' : value.toFixed(2));
const fMean = (value: number) => (Math.abs(value) >= 100 ? value.toFixed(1) : value.toFixed(2));
const concl = (value: Conclusion | null) => value ?? '—';

const fDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Mexico_City' });
};

/**
 * Notas de los analitos registrados sin datos: una por cada justificacion distinta
 * (motivo, explicacion, equipo y quien la registro); si una falla de equipo dejo
 * sin datos a varios analitos, van juntos en la misma nota.
 */
export const noDataNotes = (items: SheetItem[]): string[] => {
  const groups = new Map<string, string[]>();
  for (const item of items) {
    const n = item.no_data;
    if (!n) continue;
    const asset = n.asset_label ? ` Equipo: ${n.asset_label}.` : '';
    const by = n.recorded_by_name ? ` Registró ${n.recorded_by_name} el ${fDate(n.recorded_at)}.` : '';
    const text = `${n.reason_label}. ${n.explanation.replace(/\s+/g, ' ').trim()}${asset}${by}`;
    groups.set(text, [...(groups.get(text) ?? []), item.analyte_name]);
  }
  return [...groups.entries()].map(([text, names]) => `Sin datos — ${names.join(', ')}: ${text}`);
};

/** Observaciones del analito: cada seguimiento del mes con su estado. */
const observations = (item: SheetItem): string => {
  const parts = item.followups.map(
    (f) => `${f.level ? `N${f.level} ` : ''}${ALERT_SHORT[f.alert_code] ?? f.alert_code} (${STATUS_SHORT[f.status] ?? f.status})`,
  );
  if (item.no_data) parts.unshift(`Sin datos: ${item.no_data.reason_label} (ver nota)`);
  else if (item.status !== 'complete') parts.unshift('Captura incompleta');
  return parts.join('; ');
};

interface Column {
  label: string;
  units: number;
}

const LEVEL_COLUMNS: Column[] = [
  { label: 'ANALITO', units: 9 },
  { label: 'FUENTE DE REQUERIMIENTO', units: 7 },
  { label: 'NIVEL', units: 3 },
  { label: 'CV MENSUAL (%)', units: 4 },
  { label: 'CV PERMITIDO (%)', units: 4 },
  { label: 'ÍNDICE DE CV (ICV)', units: 4 },
  { label: 'CONCL.', units: 3 },
  { label: 'MEDIA MENSUAL', units: 5 },
  { label: 'MEDIA DEL GRUPO', units: 5 },
  { label: 'SESGO MENSUAL (%)', units: 4.5 },
  { label: 'SESGO PERMITIDO (%)', units: 4.5 },
  { label: 'ÍNDICE DE SESGO (IS)', units: 4 },
  { label: 'CONCL.', units: 3 },
  { label: 'ET MENSUAL (%)', units: 4 },
  { label: 'ET PERMITIDO (%)', units: 4 },
  { label: 'ÍNDICE DE ET (IET)', units: 4 },
  { label: 'CONCL.', units: 3 },
  { label: 'SIX SIGMA', units: 4 },
  { label: 'ERROR SIST. CRÍTICO', units: 4 },
  { label: 'CONCLUSIÓN SIX SIGMA', units: 5.5 },
];

const UNIFIED_COLUMNS: Column[] = [
  { label: 'ANALITO', units: 9 },
  { label: 'FUENTE', units: 6.5 },
  { label: 'CV UNIFICADO (%)', units: 4.5 },
  { label: 'CV PERMITIDO (%)', units: 4 },
  { label: 'ICV', units: 3.5 },
  { label: 'CONCL.', units: 3 },
  { label: 'SESGO UNIFICADO (%)', units: 4.5 },
  { label: 'SESGO PERMITIDO (%)', units: 4 },
  { label: 'IS', units: 3.5 },
  { label: 'CONCL.', units: 3 },
  { label: 'ET UNIFICADO (IDM) (%)', units: 4.5 },
  { label: 'ET PERMITIDO (%)', units: 4 },
  { label: 'IET', units: 3.5 },
  { label: 'CONCL.', units: 3 },
  { label: 'SIX SIGMA UNIFICADO', units: 4.5 },
  { label: 'DICTAMEN', units: 4 },
  { label: 'REGLAS DE WESTGARD A UTILIZAR', units: 9 },
  { label: 'OBSERVACIONES', units: 14 },
];

const HEAD_H = 22;
const ROW_H = 16;

const conclusionColor = (value: string) =>
  value === 'R' ? { color: FORM_COLORS.RED_TEXT, fill: FORM_COLORS.RED } : value === 'A' ? { color: FORM_COLORS.GREEN_TEXT, fill: undefined } : {};

const drawRow = (kit: FormPdfKit, columns: Column[], values: string[], options: { head?: boolean; fills?: Array<ReturnType<typeof rgb> | undefined> } = {}) => {
  const { widths, xs } = columnLayout(columns.map((c) => c.units));
  const h = options.head ? HEAD_H : ROW_H;
  const top = kit.y();
  values.forEach((value, i) => {
    const isConclusion = !options.head && columns[i]!.label === 'CONCL.';
    const tone = isConclusion ? conclusionColor(value) : {};
    kit.box(xs[i]!, top, widths[i]!, h, options.head ? FORM_COLORS.BLUE_SOFT : (options.fills?.[i] ?? tone.fill));
    kit.cell(value, xs[i]!, top, widths[i]!, h, {
      font: options.head || isConclusion ? kit.bold : kit.regular,
      size: options.head ? 5 : 6,
      maxLines: options.head ? 3 : 2,
      align: !options.head && (i === 0 || columns[i]!.label === 'OBSERVACIONES') ? 'left' : 'center',
      ...(tone.color ? { color: tone.color } : {}),
    });
  });
  kit.advance(h);
};

/** Abre pagina si no cabe `needed` (y repite el encabezado de la tabla). */
const ensureRoom = (kit: FormPdfKit, needed: number, columns: Column[]) => {
  if (kit.y() - needed >= FORM_BOTTOM) return;
  kit.newPage();
  drawRow(kit, columns, columns.map((c) => c.label), { head: true });
};

const indicatorValues = (row: Indicators, limits: SheetItem['limit']) => ({
  cv: [f2(row.cv), f2(limits?.allowable_cv), f2(row.cv_index), concl(row.cv_conclusion)],
  bias: [f2(row.bias), f2(limits?.allowable_bias), f2(row.bias_index), concl(row.bias_conclusion)],
  te: [f2(row.te), f2(limits?.allowable_te), f2(row.te_index), concl(row.te_conclusion)],
});

const drawContext = (kit: FormPdfKit, input: ClosurePdfInput, sheet: string) => {
  const { widths, xs } = columnLayout([3, 6, 3, 5, 2, 4, 2.5, 3.5]);
  const top = kit.y();
  const pairs: Array<[string, string]> = [
    ['SEDE:', input.branch_name],
    ['ÁREA DE PROCESO:', input.area_name],
    ['MES/AÑO:', monthNameEs(input.month).replace(/^\w/, (c) => c.toUpperCase())],
    ['HOJA:', `${sheet}${input.version ? ` · v${input.version}` : ''}`],
  ];
  pairs.forEach(([label, value], i) => {
    kit.box(xs[i * 2]!, top, widths[i * 2]!, 14, FORM_COLORS.GRAY);
    kit.cell(label, xs[i * 2]!, top, widths[i * 2]!, 14, { font: kit.bold, size: 6 });
    kit.box(xs[i * 2 + 1]!, top, widths[i * 2 + 1]!, 14);
    kit.cell(value, xs[i * 2 + 1]!, top, widths[i * 2 + 1]!, 14, { size: 6.5 });
  });
  kit.advance(14 + 6);
};

const header = (kit: FormPdfKit, input: ClosurePdfInput, sheet: string) => {
  drawFormHeader(kit, ANA_REG_053, 90, 80, 80);
  drawContext(kit, input, sheet);
};

const watermark = (kit: FormPdfKit) => {
  for (const page of kit.doc.getPages()) {
    page.drawText('VISTA PREVIA - SIN FIRMAS', {
      x: FORM_PAGE_W / 2 - 230,
      y: FORM_PAGE_H / 2 - 80,
      size: 46,
      font: kit.bold,
      color: rgb(0.85, 0.15, 0.15),
      opacity: 0.12,
      rotate: degrees(24),
    });
  }
};

export const buildClosurePdf = async (input: ClosurePdfInput): Promise<Buffer> => {
  const kit = await createFormPdfKit(`${ANA_REG_053.code} ${input.branch_name} ${input.area_name} ${input.month}`);
  const evaluated = input.items.filter((item) => item.performance);
  const noDataCount = input.items.filter((item) => item.no_data).length;

  // Hoja 1: por nivel.
  header(kit, input, 'Por nivel');
  drawRow(kit, LEVEL_COLUMNS, LEVEL_COLUMNS.map((c) => c.label), { head: true });
  for (const item of input.items) {
    const levels = item.performance?.levels ?? [];
    if (!levels.length) {
      ensureRoom(kit, ROW_H, LEVEL_COLUMNS);
      drawRow(kit, LEVEL_COLUMNS, [item.analyte_name, item.limit?.source_name ?? '—', item.no_data ? 'Sin datos' : 'Sin captura', ...Array(17).fill('')]);
      continue;
    }
    ensureRoom(kit, ROW_H * levels.length, LEVEL_COLUMNS);
    levels.forEach((level, index) => {
      const saved = item.levels.find((l) => l.level === level.level);
      const v = indicatorValues(level, item.limit);
      drawRow(kit, LEVEL_COLUMNS, [
        index === 0 ? item.analyte_name : '',
        index === 0 ? (item.limit?.source_name ?? '—') : '',
        String(level.level),
        ...v.cv,
        saved ? fMean(saved.mean) : '—',
        saved ? fMean(saved.group_mean) : '—',
        ...v.bias,
        ...v.te,
        f2(level.sigma),
        f2(level.esc),
        sigmaLabel(level.sigma),
      ]);
    });
  }
  kit.advance(6);
  kit.page().drawText(
    kit.safe('A = aceptable (índice hasta 1.00), R = rechazado. Sesgo = (media mensual - media del grupo) / media del grupo x 100. ET = |sesgo| + 1.65 x CV. Sigma = (ET permitido - |sesgo|) / CV.'),
    { x: FORM_MARGIN, y: kit.y() - 6, size: 5.5, font: kit.italic, color: FORM_COLORS.MUTED },
  );

  // Hoja 2: unificado, reglas y firmas.
  kit.newPage();
  header(kit, input, 'Unificado');
  drawRow(kit, UNIFIED_COLUMNS, UNIFIED_COLUMNS.map((c) => c.label), { head: true });
  for (const item of input.items) {
    ensureRoom(kit, ROW_H, UNIFIED_COLUMNS);
    const p = item.performance;
    if (!p) {
      drawRow(kit, UNIFIED_COLUMNS, [item.analyte_name, item.limit?.source_name ?? '—', ...Array(14).fill(''), '', observations(item) || 'Sin captura']);
      continue;
    }
    const v = indicatorValues(p.unified, item.limit);
    drawRow(kit, UNIFIED_COLUMNS, [
      item.analyte_name,
      item.limit?.source_name ?? '—',
      ...v.cv,
      ...v.bias,
      ...v.te,
      f2(p.unified.sigma),
      p.verdict === 'A' ? 'Aceptable' : 'No aceptable',
      `${p.westgard.rules} (N${p.westgard.n} R${p.westgard.r})`,
      observations(item),
    ]);
  }
  kit.advance(6);
  const notes = [
    'Unificado = raíz de la media de los cuadrados de los niveles; el dictamen del analito sale del unificado.',
    'La regla de Westgard sale de la sigma unificada con la versión vigente del ANA-PRC-003 y se configura en el control diario desde el mes siguiente.',
    `Analitos evaluados: ${evaluated.length} de ${input.items.length}${noDataCount ? `; ${noDataCount} sin datos (ver nota)` : ''}.`,
    ...noDataNotes(input.items),
  ];
  for (const note of notes) {
    for (const line of kit.wrap(kit.safe(note), kit.italic, 5.5, FORM_CONTENT_W)) {
      if (kit.y() - 8 < FORM_BOTTOM) kit.newPage();
      kit.page().drawText(line, { x: FORM_MARGIN, y: kit.y() - 6, size: 5.5, font: kit.italic, color: FORM_COLORS.MUTED });
      kit.advance(8);
    }
  }
  kit.advance(8);

  const captured: Array<CapturedFormSigner | null> = [];
  for (const slot of CLOSURE_SLOTS) {
    const signature = input.signatures.find((s) => s.slot === slot);
    captured.push(
      signature
        ? {
            name: signature.signer_name,
            role: signature.signer_title,
            image: signature.png ? await kit.doc.embedPng(signature.png).catch(() => null) : null,
            signedAt: signature.signed_at,
          }
        : null,
    );
  }
  drawFormSignatures(
    kit,
    CLOSURE_SLOTS.map((slot) => ({ heading: SLOT_SPEC[slot].heading, name: '', role: SLOT_SPEC[slot].default_title })),
    [FORM_CONTENT_W / 3, FORM_CONTENT_W / 3, FORM_CONTENT_W / 3],
    captured,
  );

  if (input.draft) watermark(kit);
  kit.footer(ANA_REG_053.code, input.generatedAt);
  return Buffer.from(await kit.doc.save());
};
