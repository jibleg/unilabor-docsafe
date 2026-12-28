import { rgb } from 'pdf-lib';
import { readSignaturePng } from '../../../../utils/signature-image';
import {
  FORM_BOTTOM,
  FORM_COLORS,
  FORM_CONTENT_W,
  FORM_MARGIN,
  columnLayout,
  createFormPdfKit,
  drawFormHeader,
  drawFormSignatures,
  formatFormDate,
  type CapturedFormSigner,
  type FormPdfKit,
} from '../../../rh-form-pdf.kit';
import { isoWeekday } from '../../engine/time';
import { getDocument, previewDocument, type DocType, type DocumentSnapshot, type PreviewDays, type PreviewVacationRow } from '../documents.service';
import type { MonthGridDay } from '../calendar.service';

/**
 * REH-REG-014 Calendarizacion de vacaciones del personal (Rev. 1, vigente desde
 * el 24/07/2026): los seis meses del semestre con los colores del formato, la
 * lista de vacaciones autorizadas por colaborador y la firma del Director
 * General. La adenda usa el mismo encabezado con la tabla de cambios.
 */

const SPEC = { code: 'REH-REG-014', title: 'CALENDARIZACIÓN DE VACACIONES DEL PERSONAL', valid_from: '24/07/2026', revision_label: '1 (Uno)' };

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

const drawLegend = (kit: FormPdfKit) => {
  const items: Array<[ReturnType<typeof rgb>, string]> = [
    [COLORS.HOLIDAY, 'Días de descanso por Ley'],
    [COLORS.COLLECTIVE, 'Periodo vacacional obligatorio UNILABOR®'],
    [COLORS.BLOCKED, 'Días no vacacionales obligatorios UNILABOR®'],
    [COLORS.POSITION, 'Días no vacacionales por puesto'],
    [COLORS.DG, 'Bloqueo de Dirección General'],
  ];
  let top = kit.y();
  let x = FORM_MARGIN;
  const right = kit.page().getWidth() - FORM_MARGIN;
  for (const [color, label] of items) {
    const width = 26 + kit.widthOf(label, kit.regular, 7);
    // Si la leyenda no cabe en el renglon, pasa al siguiente.
    if (x > FORM_MARGIN && x + width > right) {
      kit.advance(14);
      top = kit.y();
      x = FORM_MARGIN;
    }
    kit.box(x, top, 18, 9, color);
    kit.page().drawText(kit.safe(label), { x: x + 22, y: top - 7.5, size: 7, font: kit.regular, color: FORM_COLORS.INK });
    x += width + 18;
  }
  kit.advance(16);
};

const drawMonth = (kit: FormPdfKit, monthDays: MonthGridDay[], x: number, top: number, w: number) => {
  const cellW = w / 7;
  const first = monthDays[0]!;
  const month = Number(first.date.slice(5, 7));
  kit.band(MONTHS[month - 1]!, x, top, w, 11, 7);
  ['D', 'L', 'M', 'M', 'J', 'V', 'S'].forEach((label, index) => {
    kit.box(x + index * cellW, top - 11, cellW, 9, FORM_COLORS.BLUE_ROLE);
    kit.cell(label, x + index * cellW, top - 11, cellW, 9, { font: kit.bold, size: 6 });
  });
  let row = 0;
  for (const day of monthDays) {
    const column = isoWeekday(day.date) % 7; // domingo = 0
    if (column === 0 && day !== first) row += 1;
    const cellTop = top - 20 - row * 11;
    kit.box(x + column * cellW, cellTop, cellW, 11, colorOf(day) ?? undefined);
    kit.cell(String(Number(day.date.slice(8, 10))), x + column * cellW, cellTop, cellW, 11, {
      size: 6.5,
      color: column === 0 ? FORM_COLORS.RED_TEXT : FORM_COLORS.INK,
    });
  }
};

const drawCalendar = (kit: FormPdfKit, grid: MonthGridDay[]) => {
  const byMonth = new Map<string, MonthGridDay[]>();
  grid.forEach((day) => byMonth.set(day.date.slice(0, 7), [...(byMonth.get(day.date.slice(0, 7)) ?? []), day]));
  const months = [...byMonth.values()];
  const gap = 14;
  const w = (FORM_CONTENT_W - gap * 2) / 3;
  const blockH = 20 + 6 * 11 + 10;
  months.forEach((days, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    drawMonth(kit, days, FORM_MARGIN + column * (w + gap), kit.y() - row * blockH, w);
  });
  kit.advance(Math.ceil(months.length / 3) * blockH + 4);
};

const tableRow = (kit: FormPdfKit, values: string[], widths: number[], header: boolean) => {
  const lines = Math.max(1, ...values.map((value, index) => kit.wrap(value, header ? kit.bold : kit.regular, 6.5, widths[index]! - 5).length));
  const h = Math.min(4, lines) * 8 + 5;
  if (kit.y() - h < FORM_BOTTOM) kit.newPage();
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
  preview?: { days: PreviewDays; rows: PreviewVacationRow[] };
}

const PREVIEW_LABEL = 'VISTA PREVIA';

const drawVacationDocument = async (doc: DrawableDocument): Promise<FormPdfKit> => {
  const snapshot = doc.snapshot;
  const kit = await createFormPdfKit(`${SPEC.code} ${doc.folio}`);
  const layout = columnLayout([3, 10, 2.2, 1.6]);
  drawFormHeader(kit, SPEC, layout.widths[0]!, layout.widths[2]!, layout.widths[3]!);
  const periodTitle = `${snapshot.semester.half === 1 ? 'PRIMER' : 'SEGUNDO'} PERIODO VACACIONAL ${snapshot.semester.year}`;
  const subtitle =
    doc.doc_type === 'calendar'
      ? `Comprendido del ${formatFormDate(snapshot.semester.start_date)} al ${formatFormDate(snapshot.semester.end_date)} · Folio ${doc.folio}`
      : `ADENDA ${doc.sequence}: cambios posteriores a la calendarización · Folio ${doc.folio}`;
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
    drawLegend(kit);
    drawCalendar(kit, snapshot.grid);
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

  kit.advance(10);
  const signature = readSignaturePng(doc.signature_path);
  const image = signature ? await kit.doc.embedPng(signature).catch(() => null) : null;
  const captured: Array<CapturedFormSigner | null> = [
    null,
    image ? { name: doc.authorizer, role: 'Director General', image, signedAt: doc.signed_at } : null,
  ];
  drawFormSignatures(
    kit,
    [
      { heading: 'ELABORÓ', name: snapshot.generated_by ?? 'Coordinación de Recursos Humanos', role: 'Coordinación de Recursos Humanos' },
      {
        heading: 'AUTORIZÓ',
        name: doc.authorizer,
        role: 'Director General',
      },
    ],
    [FORM_CONTENT_W / 2, FORM_CONTENT_W / 2],
    captured,
  );
  kit.footer(`${SPEC.code} ${doc.folio}`, new Date(snapshot.generated_at));
  return kit;
};

export const renderVacationDocumentPdf = async (documentId: number): Promise<{ pdf: Buffer; folio: string }> => {
  const doc = await getDocument(documentId);
  const name = doc.director.full_name;
  const kit = await drawVacationDocument({ ...doc, authorizer: doc.status === 'signed' ? name : `${name} (pendiente de firma)` });
  return { pdf: Buffer.from(await kit.doc.save()), folio: doc.folio };
};

/** REH-REG-014 como saldria hoy, con «VISTA PREVIA» en lugar del folio: no se guarda ni se envia a firma. */
export const renderVacationPreviewPdf = async (
  semesterId: number,
  days: PreviewDays,
  branchId: number | null,
  userId: string,
): Promise<{ pdf: Buffer; fileName: string }> => {
  const preview = await previewDocument(semesterId, days, branchId, userId);
  const kit = await drawVacationDocument({ ...preview, folio: preview.branch_name ? `${PREVIEW_LABEL} · ${preview.branch_name}` : PREVIEW_LABEL, authorizer: 'Pendiente de firma', signature_path: null, signed_at: null, preview });
  const { year, half } = preview.snapshot.semester;
  return { pdf: Buffer.from(await kit.doc.save()), fileName: `${SPEC.code}-${year}-${half}-vista-previa.pdf` };
};
