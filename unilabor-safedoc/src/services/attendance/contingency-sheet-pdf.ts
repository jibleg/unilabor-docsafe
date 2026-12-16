import PDFDocument from 'pdfkit';
import type { ContingencyRoster } from './contingencies.service';

/** Hoja de contingencia (carta horizontal) para anotar y firmar la jornada cuando el reloj no funciona. */

const BRAND = '#00416a';
const INK = '#1f2933';
const MUTED = '#667085';
const LINE = '#98a2b3';
const MARGIN = 30;
const ROW_H = 24;
/** Renglones en blanco para quien no aparezca en la lista. */
const BLANK_ROWS = 4;

const COLUMNS = [
  { header: 'Núm.', width: 48 },
  { header: 'Nombre', width: 204 },
  { header: 'Entrada', width: 56 },
  { header: 'Firma', width: 84 },
  { header: 'Inicio descanso', width: 74 },
  { header: 'Fin descanso', width: 66 },
  { header: 'Salida', width: 56 },
  { header: 'Firma', width: 84 },
  { header: 'Nota', width: 60 },
] as const;
const TABLE_W = COLUMNS.reduce((sum, column) => sum + column.width, 0);

export const renderContingencySheet = async (roster: ContingencyRoster, date: string | null): Promise<Buffer> => {
  const doc = new PDFDocument({ size: 'LETTER', layout: 'landscape', margin: MARGIN, bufferPages: true, info: { Title: `Hoja de contingencia ${roster.branch}` } });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const text = (value: string, x: number, y: number, options: PDFKit.Mixins.TextOptions = {}) => doc.text(value, x, y, { lineBreak: false, ...options });
  const bottom = doc.page.height - MARGIN - 62;

  const header = (): void => {
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(14);
    text('Hoja de contingencia de asistencia', MARGIN, MARGIN);
    doc.fillColor(INK).fontSize(10);
    text(roster.branch, MARGIN, MARGIN + 19);
    doc.font('Helvetica').fontSize(9);
    text(`Fecha: ${date ? date.split('-').reverse().join('/') : '____ / ____ / ________'}`, MARGIN, MARGIN, { width: TABLE_W, align: 'right' });
    text('Motivo: ______________________________________________________________________________', MARGIN + 260, MARGIN + 19, { width: TABLE_W - 260, align: 'right' });
    doc.fillColor(MUTED).fontSize(8);
    text('Cada persona anota la hora real (formato de 24 horas) y firma al entrar y al salir. Solo se usa cuando el reloj no funciona.', MARGIN, MARGIN + 37);
    const y = MARGIN + 52;
    doc.rect(MARGIN, y, TABLE_W, 18).fill(BRAND);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8);
    let x = MARGIN;
    for (const column of COLUMNS) {
      text(column.header, x + 4, y + 6, { width: column.width - 8, align: column.header === 'Nombre' ? 'left' : 'center' });
      x += column.width;
    }
    doc.y = y + 18;
  };

  header();
  const rows = [...roster.people, ...Array.from({ length: BLANK_ROWS }, () => null)];
  for (const person of rows) {
    if (doc.y + ROW_H > bottom) {
      doc.addPage();
      header();
    }
    const y = doc.y;
    let x = MARGIN;
    doc.lineWidth(0.6).strokeColor(LINE);
    for (const column of COLUMNS) {
      doc.rect(x, y, column.width, ROW_H).stroke();
      x += column.width;
    }
    if (person) {
      doc.fillColor(INK).font('Helvetica').fontSize(8.5);
      text(person.number ?? '', MARGIN + 3, y + 8, { width: COLUMNS[0].width - 6, align: 'center' });
      text(person.full_name, MARGIN + COLUMNS[0].width + 4, y + 8, { width: COLUMNS[1].width - 8, height: 11, ellipsis: true, lineBreak: true });
    }
    doc.y = y + ROW_H;
  }

  const { count } = doc.bufferedPageRange();
  for (let index = 0; index < count; index += 1) {
    doc.switchToPage(index);
    // El pie va debajo del margen: sin esto pdfkit abre otra pagina.
    doc.page.margins.bottom = 0;
    const y = doc.page.height - MARGIN - 24;
    doc.lineWidth(0.8).strokeColor(INK);
    doc.moveTo(MARGIN, y).lineTo(MARGIN + 260, y).stroke();
    doc.moveTo(MARGIN + 300, y).lineTo(MARGIN + 560, y).stroke();
    doc.fillColor(MUTED).font('Helvetica').fontSize(8);
    text('Nombre y firma del responsable de la sucursal', MARGIN, y + 5);
    text('Recibe y captura en SafeDoc (RH): nombre, firma y fecha', MARGIN + 300, y + 5);
    text(`Página ${index + 1} de ${count}`, MARGIN, y + 5, { width: TABLE_W, align: 'right' });
  }
  doc.end();
  return done;
};
