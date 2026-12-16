import PDFDocument from 'pdfkit';
import { toLocalIso } from './data.service';
import { personTotals, type LaborRecord, type RecordCorrection, type RecordDay, type RecordIssue, type RecordPerson } from './types';

/** Registro de jornada en PDF (carta horizontal), una seccion por persona. */

const BRAND = '#00416a';
const INK = '#1f2933';
const MUTED = '#667085';
const LINE = '#d0d5dd';
const ZEBRA = '#f4f7fa';
const MARGIN = 30;
const ROW_H = 14;
const FOOTER_H = 26;

const clock = (iso: string | null, date: string, source: string | null): string => {
  if (!iso) return '-';
  return `${iso.slice(11, 16)}${iso.slice(0, 10) === date ? '' : ' (+1)'}${source && source !== 'reloj' ? ' *' : ''}`;
};
const hours = (value: number | null): string => (value === null ? '-' : value.toFixed(2));
const dmy = (iso: string): string => iso.slice(0, 10).split('-').reverse().join('/');
const dmyTime = (iso: string): string => `${dmy(iso)} ${iso.slice(11, 16)}`;

const CORRECTION_LABEL: Record<string, string> = {
  resultado: 'Resultado', entrada: 'Entrada', salida: 'Salida', descanso_min: 'Descanso (min)',
  horas_ordinarias: 'Ordinarias', horas_extra: 'Extra', excedente_sin_autorizar: 'Sin autorizar',
};
const correctionValue = (value: string | number | null | undefined): string =>
  value === null || value === undefined ? 'sin dato' : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? dmyTime(value) : String(value);

/** 'Corregido el 05/01/2027 10:00 por RH (Incidencia: motivo). Extra: 0 a 2; Salida: ...' */
const readableCorrection = (item: RecordCorrection): string => {
  const changes = Object.keys(item.after).map((key) => `${CORRECTION_LABEL[key] ?? key}: ${correctionValue(item.before[key])} a ${correctionValue(item.after[key])}`);
  return `Corregido el ${dmyTime(item.at)} por ${item.by ?? 'SafeDoc'} (${[item.cause, item.note].filter(Boolean).join(': ')}). ${changes.join('; ')}.`;
};

const COLUMNS: ReadonlyArray<{ header: string; width: number; align: 'left' | 'center'; value: (day: RecordDay) => string }> = [
  { header: 'Fecha', width: 56, align: 'center', value: (day) => dmy(day.date) },
  { header: 'Turno', width: 68, align: 'center', value: (day) => (day.shift_start ? `${day.shift_start} - ${day.shift_end ?? ''}` : '-') },
  { header: 'Entrada', width: 54, align: 'center', value: (day) => clock(day.clock_in, day.date, day.clock_in_source) },
  { header: 'Salida', width: 60, align: 'center', value: (day) => clock(day.clock_out, day.date, day.clock_out_source) },
  {
    header: 'Descanso', width: 82, align: 'center',
    value: (day) => (day.breaks.length > 0 ? day.breaks.map((item) => `${item.start.slice(11, 16)}-${item.end.slice(11, 16)}`).join(', ') : day.break_minutes === null ? '-' : `${day.break_minutes} min`),
  },
  { header: 'Trabajadas', width: 52, align: 'center', value: (day) => hours(day.worked_hours) },
  { header: 'Ordinarias', width: 52, align: 'center', value: (day) => hours(day.ordinary_hours) },
  { header: 'Extra', width: 40, align: 'center', value: (day) => hours(day.overtime_hours) },
  { header: 'Sin autorizar', width: 58, align: 'center', value: (day) => hours(day.unauthorized_hours) },
  { header: 'Resultado', width: 82, align: 'left', value: (day) => day.result },
  { header: 'Incidencia', width: 128, align: 'left', value: (day) => [day.incident, day.pending_review ? 'En revisión' : null, day.corrections.length ? `Corregido (${day.corrections.length})` : null].filter(Boolean).join(' · ') || '-' },
];
const TABLE_W = COLUMNS.reduce((sum, column) => sum + column.width, 0);

export const renderLaborRecordPdf = async (record: LaborRecord, issue: RecordIssue | null, generatedAt: Date, timeZone = 'America/Mexico_City'): Promise<Buffer> => {
  const doc = new PDFDocument({
    size: 'LETTER', layout: 'landscape', margin: MARGIN, bufferPages: true,
    info: { Title: issue ? `Registro de jornada ${issue.folio}` : 'Mi registro de jornada', CreationDate: generatedAt, ModDate: generatedAt },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const width = doc.page.width - MARGIN * 2;
  const bottom = doc.page.height - MARGIN - FOOTER_H;
  const line = (text: string, x: number, y: number, options: PDFKit.Mixins.TextOptions = {}): void => {
    doc.text(text, x, y, { lineBreak: false, ...options });
  };

  const header = (): void => {
    const { employer } = record;
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(13);
    line(employer?.legal_name ?? 'UNILABOR', MARGIN, MARGIN, { width: width * 0.62, height: 15, ellipsis: true, lineBreak: true });
    doc.fillColor(MUTED).font('Helvetica').fontSize(8);
    line(
      employer
        ? [`RFC ${employer.tax_id}`, employer.employer_registration ? `Registro patronal ${employer.employer_registration}` : null, employer.person_type === 'company' ? 'Persona moral' : 'Persona física'].filter(Boolean).join('  |  ')
        : 'Sin patrón registrado',
      MARGIN, MARGIN + 18,
    );
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(12);
    line('Registro electrónico de la jornada laboral', MARGIN, MARGIN, { width, align: 'right' });
    doc.fillColor(MUTED).font('Helvetica').fontSize(8);
    line([issue ? `Folio ${issue.folio}` : 'Consulta del colaborador', `Periodo ${dmy(record.period.from)} a ${dmy(record.period.to)}`, record.scope.branch].filter(Boolean).join('  |  '), MARGIN, MARGIN + 18, { width, align: 'right' });
    doc.moveTo(MARGIN, MARGIN + 32).lineTo(MARGIN + width, MARGIN + 32).strokeColor(BRAND).lineWidth(1.2).stroke();
    doc.y = MARGIN + 40;
  };

  const newPage = (): void => {
    doc.addPage();
    header();
  };

  const personHeader = (person: RecordPerson, continued: boolean): void => {
    const y = doc.y;
    doc.rect(MARGIN, y, TABLE_W, 26).fillAndStroke(ZEBRA, LINE);
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(9.5);
    line(`${person.name}${continued ? ' (continúa)' : ''}`, MARGIN + 6, y + 4);
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.5);
    line([`CURP ${person.curp ?? 'sin registrar'}`, `Puesto: ${person.position ?? 'sin registrar'}`, person.branch, person.employee_number ? `Núm. ${person.employee_number}` : null].filter(Boolean).join('  |  '), MARGIN + 6, y + 15.5);
    doc.y = y + 30;
    let x = MARGIN;
    const top = doc.y;
    doc.rect(MARGIN, top, TABLE_W, ROW_H + 2).fill(BRAND);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(7);
    for (const column of COLUMNS) {
      line(column.header, x + 3, top + 5, { width: column.width - 6, align: column.align });
      x += column.width;
    }
    doc.y = top + ROW_H + 2;
  };

  header();
  if (record.people.length === 0) {
    doc.fillColor(MUTED).font('Helvetica').fontSize(10);
    line('Sin registros en el periodo.', MARGIN, doc.y + 10);
  }
  for (const person of record.people) {
    if (doc.y + 90 > bottom) newPage();
    personHeader(person, false);
    person.days.forEach((day, index) => {
      if (doc.y + ROW_H > bottom) {
        newPage();
        personHeader(person, true);
      }
      const y = doc.y;
      if (index % 2 === 1) doc.rect(MARGIN, y, TABLE_W, ROW_H).fill(ZEBRA);
      doc.fillColor(INK).font('Helvetica').fontSize(7.5);
      let x = MARGIN;
      for (const column of COLUMNS) {
        doc.text(column.value(day), x + 3, y + 4, { width: column.width - 6, height: 8, align: column.align, ellipsis: true });
        x += column.width;
      }
      doc.y = y + ROW_H;
    });
    const totals = personTotals(person.days);
    if (doc.y + ROW_H > bottom) newPage();
    const y = doc.y;
    doc.moveTo(MARGIN, y).lineTo(MARGIN + TABLE_W, y).strokeColor(LINE).lineWidth(0.8).stroke();
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(7.5);
    line(`Total: ${totals.worked.toFixed(2)} h trabajadas  |  ${totals.ordinary.toFixed(2)} ordinarias  |  ${totals.overtime.toFixed(2)} extra  |  ${totals.unauthorized.toFixed(2)} sin autorizar`, MARGIN + 3, y + 4);
    doc.y = y + ROW_H + 2;

    const corrections = person.days.flatMap((day) => day.corrections.map((correction) => `${dmy(day.date)}: ${readableCorrection(correction)}`));
    if (corrections.length > 0) {
      if (doc.y + 24 > bottom) newPage();
      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(7.5);
      line('Correcciones', MARGIN + 3, doc.y);
      doc.y += 10;
      for (const text of corrections) {
        doc.font('Helvetica').fontSize(6.8);
        const height = doc.heightOfString(text, { width: TABLE_W - 6 }) + 2;
        if (doc.y + height > bottom) newPage();
        const top = doc.y;
        doc.fillColor(INK).font('Helvetica').fontSize(6.8).text(text, MARGIN + 3, top, { width: TABLE_W - 6 });
        doc.y = top + height;
      }
    }
    doc.y += 10;
  }

  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index);
    doc.page.margins.bottom = 0;
    const y = doc.page.height - MARGIN - 10;
    doc.fillColor(MUTED).font('Helvetica').fontSize(6.5);
    line('* Captura manual o de contingencia. (+1) Salida al día siguiente. «Sin autorizar»: tiempo sobre el turno sin autorización registrada.', MARGIN, y - 9);
    line(issue ? `Emitido ${dmyTime(issue.issued_at)} por ${issue.issued_by}  |  Sello ${issue.seal}` : `Generado ${dmyTime(toLocalIso(generatedAt, timeZone))}. Documento de consulta, sin folio ni sello.`, MARGIN, y);
    line(`Página ${index + 1} de ${range.count}`, MARGIN, y, { width, align: 'right' });
  }
  doc.end();
  return done;
};
