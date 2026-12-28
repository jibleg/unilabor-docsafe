import { rgb, type PDFImage } from 'pdf-lib';
import { readSignaturePng } from '../../../../utils/signature-image';
import {
  FORM_COLORS,
  FORM_CONTENT_W,
  FORM_MARGIN,
  columnLayout,
  createFormPdfKit,
  drawFormHeader,
  formatFormDate,
  type FormPdfKit,
} from '../../../rh-form-pdf.kit';
import { addDays, isoWeekday } from '../../engine/time';
import { getDocument, previewDocument, type DocType, type DocumentSnapshot, type PreviewDays, type PreviewOptions, type PreviewVacationRow } from '../documents.service';
import type { MonthGridDay } from '../calendar.service';

/**
 * REH-REG-014 Calendarizacion de vacaciones del personal (Rev. 1, vigente desde
 * el 24/07/2026): los seis meses del semestre a hoja completa, con los colores del
 * formato y las iniciales de quien sale cada dia; en las hojas siguientes, la
 * lista de vacaciones autorizadas por colaborador. Todas las hojas llevan al pie
 * las firmas de Recursos Humanos y del Director General. La adenda usa el mismo encabezado con la tabla de cambios.
 */

const SPEC = { code: 'REH-REG-014', title: 'CALENDARIZACIÓN DE VACACIONES DEL PERSONAL', valid_from: '24/07/2026', revision_label: '1 (Uno)' };

/** Pie minimo pegado al borde: el resto de la hoja es para el contenido. */
const FOOTER = { size: 4.5, y: 19 };
/** Franja de firmas, fija al pie de todas las hojas. */
const SIGNATURES = { top: 59, headH: 9.5, signH: 22.5 };
const PAGE_BOTTOM = SIGNATURES.top + 5;

const COLORS = {
  HOLIDAY: rgb(1, 0.9, 0.6),
  /** Verde: el azul claro se confundia con el renglon de los dias de la semana. */
  COLLECTIVE: rgb(0.45, 0.8, 0.5),
  BLOCKED: rgb(0.82, 0.82, 0.82),
  POSITION: rgb(1, 0.55, 0.55),
  DG: rgb(0.66, 0.55, 0.93),
};

const MONTHS = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

const colorOf = (day: MonthGridDay) => {
  if (day.holiday) return COLORS.HOLIDAY;
  if (day.marks.some((mark) => mark.kind === 'dg_blocked')) return COLORS.DG;
  if (day.marks.some((mark) => mark.kind === 'collective')) return COLORS.COLLECTIVE;
  if (day.marks.some((mark) => mark.kind === 'position_blocked')) return COLORS.POSITION;
  if (day.adjacent || day.marks.some((mark) => mark.kind === 'blocked' || mark.kind === 'evaluation')) return COLORS.BLOCKED;
  return null;
};

/** Iniciales (clave del colaborador) que van en la casilla de un dia. */
export interface DayInitials {
  code: string;
  /** Solicitado y aun sin resolver: se imprime en otro color. */
  requested: boolean;
}

type DateRange = { start: string; end: string };

/** Iniciales por fecha a partir de los rangos de cada colaborador, en orden alfabetico. */
export const initialsByDay = (
  rows: Array<{ employee_code: string; ranges: DateRange[]; requested_ranges?: DateRange[] }>,
  show: PreviewDays,
): Map<string, DayInitials[]> => {
  const result = new Map<string, DayInitials[]>();
  const add = (code: string, ranges: DateRange[], requested: boolean) => {
    for (const range of ranges) {
      for (let date = range.start; date <= range.end; date = addDays(date, 1)) result.set(date, [...(result.get(date) ?? []), { code, requested }]);
    }
  };
  for (const row of rows) {
    if (show !== 'requested') add(row.employee_code, row.ranges, false);
    if (show !== 'authorized') add(row.employee_code, row.requested_ranges ?? [], true);
  }
  result.forEach((list) => list.sort((a, b) => a.code.localeCompare(b.code, 'es')));
  return result;
};

const REQUESTED_COLOR = rgb(0.76, 0.25, 0.05);
const INITIALS_SIZES = [5, 4.5, 4];
const DAY_NUMBER_H = 8;

/** Iniciales de un dia bajo su numero: baja la letra hasta que quepan todas; si aun asi no caben, cierra con «+N». */
const drawInitials = (kit: FormPdfKit, people: DayInitials[], x: number, top: number, w: number, h: number) => {
  const pad = 1.8;
  const linesFor = (size: number): DayInitials[][] => {
    const space = kit.widthOf(' ', kit.bold, size);
    const lines: DayInitials[][] = [];
    let used = Infinity;
    for (const person of people) {
      const width = kit.widthOf(person.code, kit.bold, size);
      if (used + space + width > w - pad * 2) {
        lines.push([]);
        used = -space;
      }
      lines[lines.length - 1]!.push(person);
      used += space + width;
    }
    return lines;
  };
  const maxLines = (size: number) => Math.floor((h - DAY_NUMBER_H) / (size + 0.7));
  const size = INITIALS_SIZES.find((option) => linesFor(option).length <= maxLines(option)) ?? INITIALS_SIZES[INITIALS_SIZES.length - 1]!;
  const lines = linesFor(size);
  const shown = lines.slice(0, maxLines(size));
  if (shown.length < lines.length) {
    const last = shown[shown.length - 1]!;
    last.pop();
    const hidden = people.length - shown.reduce((sum, line) => sum + line.length, 0);
    last.push({ code: `+${hidden}`, requested: false });
  }
  shown.forEach((line, index) => {
    let cursor = x + pad;
    for (const person of line) {
      kit.page().drawText(kit.safe(person.code), {
        x: cursor,
        y: top - DAY_NUMBER_H - (index + 1) * (size + 0.7) + 1.2,
        size,
        font: kit.bold,
        color: person.requested ? REQUESTED_COLOR : FORM_COLORS.INK,
      });
      cursor += kit.widthOf(`${person.code} `, kit.bold, size);
    }
  });
};

/** Solo se explica el color de las iniciales cuando hay dias solicitados. */
const INITIALS_LEGEND: Record<PreviewDays, Array<[string, boolean]>> = {
  authorized: [],
  requested: [['Iniciales: solicitado sin resolver', true]],
  both: [['Iniciales: autorizado', false], ['solicitado sin resolver', true]],
};

const drawLegend = (kit: FormPdfKit, show: PreviewDays) => {
  const items: Array<[ReturnType<typeof rgb>, string]> = [
    [COLORS.HOLIDAY, 'Días de descanso por Ley'],
    [COLORS.COLLECTIVE, 'Periodo vacacional obligatorio UNILABOR®'],
    [COLORS.BLOCKED, 'Días no vacacionales obligatorios UNILABOR®'],
    [COLORS.POSITION, 'Días no vacacionales por puesto'],
    [COLORS.DG, 'Bloqueo de Dirección General'],
  ];
  const notes = INITIALS_LEGEND[show];
  const swatchW = 14;
  const textGap = 3;
  const minGap = 8;
  // Todo en un solo renglon: baja la letra hasta que quepa y reparte el espacio que sobra.
  const contentW = (size: number): number =>
    items.reduce((sum, [, label]) => sum + swatchW + textGap + kit.widthOf(label, kit.regular, size), 0) +
    notes.reduce((sum, [label]) => sum + kit.widthOf(label, kit.bold, size), 0);
  const gaps = items.length + notes.length - 1;
  let size = 7;
  while (size > 4 && contentW(size) + gaps * minGap > FORM_CONTENT_W) size -= 0.1;
  const gap = Math.min(18, (FORM_CONTENT_W - contentW(size)) / gaps);
  const top = kit.y();
  const baseline = top - 4.5 - size * 0.35;
  let x = FORM_MARGIN;
  for (const [color, label] of items) {
    kit.box(x, top, swatchW, 9, color);
    kit.page().drawText(kit.safe(label), { x: x + swatchW + textGap, y: baseline, size, font: kit.regular, color: FORM_COLORS.INK });
    x += swatchW + textGap + kit.widthOf(label, kit.regular, size) + gap;
  }
  for (const [label, requested] of notes) {
    kit.page().drawText(kit.safe(label), { x, y: baseline, size, font: kit.bold, color: requested ? REQUESTED_COLOR : FORM_COLORS.INK });
    x += kit.widthOf(label, kit.bold, size) + gap;
  }
  kit.advance(15);
};

/** Renglones de semana que ocupa el mes (la semana empieza en domingo). */
const weeksOf = (monthDays: MonthGridDay[]): number => Math.ceil(((isoWeekday(monthDays[0]!.date) % 7) + monthDays.length) / 7);

const MONTH_HEAD_H = 20;

const drawMonth = (kit: FormPdfKit, monthDays: MonthGridDay[], initials: Map<string, DayInitials[]>, x: number, top: number, w: number, cellH: number) => {
  const cellW = w / 7;
  const first = monthDays[0]!;
  const month = Number(first.date.slice(5, 7));
  kit.band(MONTHS[month - 1]!, x, top, w, 11, 7.5);
  ['D', 'L', 'M', 'M', 'J', 'V', 'S'].forEach((label, index) => {
    kit.box(x + index * cellW, top - 11, cellW, 9, FORM_COLORS.BLUE_ROLE);
    kit.cell(label, x + index * cellW, top - 11, cellW, 9, { font: kit.bold, size: 6 });
  });
  const offset = isoWeekday(first.date) % 7; // domingo = 0
  monthDays.forEach((day, index) => {
    const column = (offset + index) % 7;
    const left = x + column * cellW;
    const cellTop = top - MONTH_HEAD_H - Math.floor((offset + index) / 7) * cellH;
    kit.box(left, cellTop, cellW, cellH, colorOf(day) ?? undefined);
    kit.page().drawText(String(Number(day.date.slice(8, 10))), {
      x: left + 2,
      y: cellTop - 7,
      size: 6.5,
      font: kit.regular,
      color: column === 0 ? FORM_COLORS.RED_TEXT : FORM_COLORS.GRAY_TEXT,
    });
    const people = initials.get(day.date);
    if (people) drawInitials(kit, people, left, cellTop, cellW, cellH);
  });
};

/** Los seis meses (3 x 2) ocupan todo lo que queda de la hoja. */
const drawCalendar = (kit: FormPdfKit, grid: MonthGridDay[], initials: Map<string, DayInitials[]>) => {
  const byMonth = new Map<string, MonthGridDay[]>();
  grid.forEach((day) => byMonth.set(day.date.slice(0, 7), [...(byMonth.get(day.date.slice(0, 7)) ?? []), day]));
  const months = [...byMonth.values()];
  const rows = [months.slice(0, 3), months.slice(3)];
  const gap = 8;
  const w = (FORM_CONTENT_W - gap * 2) / 3;
  const weeks = rows.map((row) => Math.max(...row.map(weeksOf)));
  const cellH = (kit.y() - PAGE_BOTTOM - gap - MONTH_HEAD_H * rows.length) / weeks.reduce((sum, value) => sum + value, 0);
  rows.forEach((row, index) => {
    row.forEach((days, column) => drawMonth(kit, days, initials, FORM_MARGIN + column * (w + gap), kit.y(), w, cellH));
    kit.advance(MONTH_HEAD_H + weeks[index]! * cellH + gap);
  });
};

const tableRow = (kit: FormPdfKit, values: string[], widths: number[], header: boolean) => {
  const lines = Math.max(1, ...values.map((value, index) => kit.wrap(value, header ? kit.bold : kit.regular, 6.5, widths[index]! - 5).length));
  const h = Math.min(4, lines) * 8 + 5;
  if (kit.y() - h < PAGE_BOTTOM) kit.newPage();
  let x = FORM_MARGIN;
  values.forEach((value, index) => {
    kit.box(x, kit.y(), widths[index]!, h, header ? FORM_COLORS.GRAY : undefined);
    kit.cell(value, x, kit.y(), widths[index]!, h, { font: header ? kit.bold : kit.regular, size: 6.5, align: header ? 'center' : 'left', maxLines: 4 });
    x += widths[index]!;
  });
  kit.advance(h);
};

const rangesText = (ranges: Array<{ start: string; end: string; days: number }>): string =>
  ranges.map((range) => (range.start === range.end ? formatFormDate(range.start) : `${formatFormDate(range.start)} al ${formatFormDate(range.end)}`)).join(', ');

const drawAuthorizedTable = (kit: FormPdfKit, rows: DocumentSnapshot['vacations']) => {
  kit.band('VACACIONES AUTORIZADAS POR COLABORADOR', FORM_MARGIN, kit.y(), FORM_CONTENT_W, 12);
  kit.advance(12);
  const widths = columnLayout([5, 4, 2.5, 10.3, 1.2]).widths;
  tableRow(kit, ['Colaborador', 'Puesto', 'Sucursal', 'Fechas', 'Días'], widths, true);
  if (rows.length === 0) tableRow(kit, ['Sin vacaciones autorizadas', '', '', '', ''], widths, false);
  for (const row of rows) {
    tableRow(
      kit,
      [`${row.full_name} (${row.employee_code})`, row.position ?? '', row.branch_name ?? '', rangesText(row.ranges) || '—', String(row.total_days)],
      widths,
      false,
    );
  }
};

/** Tabla de la vista previa cuando incluye dias solicitados que RH aun no resuelve. */
const drawRequestedTable = (kit: FormPdfKit, rows: PreviewVacationRow[], both: boolean) => {
  kit.band(`VACACIONES ${both ? 'AUTORIZADAS Y ' : ''}SOLICITADAS (SIN RESOLVER) POR COLABORADOR`, FORM_MARGIN, kit.y(), FORM_CONTENT_W, 12);
  kit.advance(12);
  const widths = columnLayout(both ? [5, 4, 2.5, 5.5, 1.2, 5.5, 1.2] : [5, 4, 2.5, 9, 1.2]).widths;
  const line = (person: string[], authorized: string[], requested: string[], header: boolean) =>
    tableRow(kit, [...person, ...(both ? authorized : []), ...requested], widths, header);
  line(['Colaborador', 'Puesto', 'Sucursal'], ['Autorizadas', 'Días'], ['Solicitadas', 'Días'], true);
  if (rows.length === 0) line([both ? 'Sin vacaciones' : 'Sin solicitudes por resolver', '', ''], ['', ''], ['', ''], false);
  for (const row of rows) {
    line(
      [`${row.full_name} (${row.employee_code})`, row.position ?? '', row.branch_name ?? ''],
      [rangesText(row.ranges) || '—', String(row.total_days)],
      [rangesText(row.requested_ranges) || '—', String(row.requested_days)],
      false,
    );
  }
};

interface PageSigner {
  heading: string;
  name: string;
  image: PDFImage | null;
  signedAt: string | null;
}

/** Firmas en una franja compacta: cargo arriba; firma y nombre debajo. */
const drawPageSignatures = (kit: FormPdfKit, signers: PageSigner[]) => {
  const { top, headH, signH } = SIGNATURES;
  const w = FORM_CONTENT_W / signers.length;
  signers.forEach((signer, index) => {
    const x = FORM_MARGIN + index * w;
    kit.box(x, top, w, headH, FORM_COLORS.BLUE_ROLE);
    kit.cell(signer.heading, x, top, w, headH, { font: kit.bold, size: 5 });
    kit.box(x, top - headH, w, signH);
    if (signer.image) kit.image(signer.image, x, top - headH, w, signH - 7, 1);
    if (signer.image && signer.signedAt) {
      const stamp = kit.safe(`Firma registrada el ${formatFormDate(signer.signedAt.slice(0, 10))}`);
      kit.page().drawText(stamp, { x: x + w - 4 - kit.widthOf(stamp, kit.regular, 4.5), y: top - headH - 6, size: 4.5, font: kit.regular, color: FORM_COLORS.MUTED });
    }
    kit.cell(signer.name, x, top - headH - signH + 8, w, 8, { size: 5.5 });
  });
};

interface DrawableDocument {
  doc_type: DocType;
  sequence: number;
  folio: string;
  snapshot: DocumentSnapshot;
  /** Nombre que va en AUTORIZÓ. */
  authorizer: string;
  signature_path: string | null;
  signed_at: string | null;
  /** Solo en la vista previa: filtro de dias y sus filas. */
  preview?: { days: PreviewDays; rows: PreviewVacationRow[]; branch_name: string | null };
}

const PREVIEW_LABEL = 'VISTA PREVIA';

const drawVacationDocument = async (doc: DrawableDocument): Promise<FormPdfKit> => {
  const snapshot = doc.snapshot;
  const base = await createFormPdfKit(`${SPEC.code} ${doc.folio}`);
  const signature = readSignaturePng(doc.signature_path);
  const signers: PageSigner[] = [
    { heading: 'ELABORÓ · Coordinación de Recursos Humanos', name: snapshot.generated_by ?? '', image: null, signedAt: null },
    {
      heading: 'AUTORIZÓ · Director General',
      name: doc.authorizer,
      image: signature ? await base.doc.embedPng(signature).catch(() => null) : null,
      signedAt: doc.signed_at,
    },
  ];
  // Cada hoja nace ya con sus firmas.
  const kit: FormPdfKit = {
    ...base,
    newPage: () => {
      base.newPage();
      drawPageSignatures(base, signers);
    },
  };
  drawPageSignatures(kit, signers);
  const layout = columnLayout([3, 10, 2.2, 1.6]);
  drawFormHeader(kit, SPEC, layout.widths[0]!, layout.widths[2]!, layout.widths[3]!);
  const periodTitle = `${snapshot.semester.half === 1 ? 'PRIMER' : 'SEGUNDO'} PERIODO VACACIONAL ${snapshot.semester.year}`;
  // La vista previa no tiene folio: en su lugar va la unidad, si se eligio una.
  const reference = doc.preview ? doc.preview.branch_name : `Folio ${doc.folio}`;
  const scope =
    doc.doc_type === 'calendar'
      ? `Comprendido del ${formatFormDate(snapshot.semester.start_date)} al ${formatFormDate(snapshot.semester.end_date)}`
      : `ADENDA ${doc.sequence}: cambios posteriores a la calendarización`;
  const subtitle = [scope, reference].filter(Boolean).join(' · ');
  kit.page().drawText(kit.safe(periodTitle), { x: FORM_MARGIN, y: kit.y() - 9, size: 9, font: kit.bold, color: FORM_COLORS.INK });
  kit.page().drawText(kit.safe(subtitle), {
    x: FORM_MARGIN + FORM_CONTENT_W - kit.widthOf(subtitle, kit.bold, 8.5),
    y: kit.y() - 9,
    size: 8.5,
    font: kit.bold,
    color: FORM_COLORS.NAVY,
  });
  kit.advance(18);

  if (doc.doc_type === 'calendar') {
    const show = doc.preview?.days ?? 'authorized';
    drawLegend(kit, show);
    drawCalendar(kit, snapshot.grid, initialsByDay(doc.preview?.rows ?? snapshot.vacations, show));
    kit.newPage();
    if (doc.preview && doc.preview.days !== 'authorized') drawRequestedTable(kit, doc.preview.rows, doc.preview.days === 'both');
    else drawAuthorizedTable(kit, snapshot.vacations);
  } else {
    kit.band('CAMBIOS AUTORIZADOS DESPUÉS DE PUBLICADA LA CALENDARIZACIÓN', FORM_MARGIN, kit.y(), FORM_CONTENT_W, 12);
    kit.advance(12);
    const widths = columnLayout([2.6, 3, 4.5, 4, 4.5, 4.5, 1.2, 2, 5]).widths;
    tableRow(kit, ['Folio', 'Tipo', 'Colaborador', 'Puesto / sucursal', 'Se agregan', 'Se quitan', 'Días', 'Resuelto', 'Motivo'], widths, true);
    if (snapshot.changes.length === 0) tableRow(kit, ['', '', 'Sin cambios nuevos', '', '', '', '', '', ''], widths, false);
    for (const change of snapshot.changes) {
      tableRow(
        kit,
        [
          change.folio ?? '',
          change.kind_label,
          change.employee_name,
          [change.position, change.branch_name].filter(Boolean).join(' · '),
          change.added.map(formatFormDate).join(', '),
          change.removed.map(formatFormDate).join(', '),
          String(change.net_days),
          formatFormDate(change.resolved_at),
          change.notes ?? '',
        ],
        widths,
        false,
      );
    }
  }

  kit.footer(`${SPEC.code} ${doc.folio}`, new Date(snapshot.generated_at), FOOTER);
  return kit;
};

export const renderVacationDocumentPdf = async (documentId: number): Promise<{ pdf: Buffer; folio: string }> => {
  const doc = await getDocument(documentId);
  const name = doc.director.full_name;
  const kit = await drawVacationDocument({ ...doc, authorizer: doc.status === 'signed' ? name : `${name} (pendiente de firma)` });
  return { pdf: Buffer.from(await kit.doc.save()), folio: doc.folio };
};

/** REH-REG-014 como saldria hoy, sin folio y con «VISTA PREVIA» en el pie: no se guarda ni se envia a firma. */
export const renderVacationPreviewPdf = async (
  semesterId: number,
  options: PreviewOptions,
  userId: string,
): Promise<{ pdf: Buffer; fileName: string }> => {
  const preview = await previewDocument(semesterId, options, userId);
  const kit = await drawVacationDocument({ ...preview, folio: preview.branch_name ? `${PREVIEW_LABEL} · ${preview.branch_name}` : PREVIEW_LABEL, authorizer: preview.director_name ?? 'Pendiente de firma', signature_path: null, signed_at: null, preview });
  const { year, half } = preview.snapshot.semester;
  return { pdf: Buffer.from(await kit.doc.save()), fileName: `${SPEC.code}-${year}-${half}-vista-previa.pdf` };
};
