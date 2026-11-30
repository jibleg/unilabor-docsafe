import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { resolveFormLogo, formatFormStamp } from '../../../rh-form-pdf.kit';
import { winAnsiSafe } from '../../../reading/reading-annex.pdf';

/** Kit minimo para hojas carta verticales de vacaciones (REH-REG-016 y constancia del art. 81). */

export const P_W = 612;
export const P_H = 792;
export const P_M = 48;
export const P_CONTENT = P_W - P_M * 2;

export const COLORS = {
  INK: rgb(0.1, 0.1, 0.1),
  NAVY: rgb(0.043, 0.31, 0.541),
  MUTED: rgb(0.45, 0.45, 0.45),
  SOFT: rgb(0.94, 0.95, 0.97),
  WHITE: rgb(1, 1, 1),
};

export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const longDate = (date: string): string => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${d} de ${MONTHS[m - 1]} de ${y}`;
};

export const shortDate = (date: string | null): string => (date ? date.slice(0, 10).split('-').reverse().join('/') : '');

export interface PortraitKit {
  doc: PDFDocument;
  page: () => PDFPage;
  regular: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
  logo: PDFImage | null;
  y: () => number;
  move: (delta: number) => void;
  ensure: (height: number) => void;
  text: (value: string, options?: { x?: number; size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; width?: number; align?: 'left' | 'center' | 'right'; gap?: number }) => void;
  box: (x: number, top: number, w: number, h: number, fill?: ReturnType<typeof rgb>) => void;
  image: (png: PDFImage, x: number, top: number, w: number, h: number) => void;
  /** Tabla de dos columnas (etiqueta / valor). */
  pairs: (rows: Array<[string, string]>, labelW?: number) => void;
  footer: (label: string, generatedAt: Date) => void;
}

export const createPortraitKit = async (title: string): Promise<PortraitKit> => {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor('UNILABOR · SafeDoc');
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(StandardFonts.HelveticaOblique);
  const logoBytes = resolveFormLogo();
  const logo = logoBytes ? await doc.embedPng(logoBytes).catch(() => null) : null;
  let page = doc.addPage([P_W, P_H]);
  let y = P_H - P_M;

  const wrap = (value: string, font: PDFFont, size: number, maxWidth: number): string[] => {
    const lines: string[] = [];
    for (const paragraph of winAnsiSafe(value).split('\n')) {
      let current = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const candidate = current ? `${current} ${word}` : word;
        if (!current || font.widthOfTextAtSize(candidate, size) <= maxWidth) current = candidate;
        else {
          lines.push(current);
          current = word;
        }
      }
      lines.push(current);
    }
    return lines;
  };

  const ensure = (height: number) => {
    if (y - height < P_M + 20) {
      page = doc.addPage([P_W, P_H]);
      y = P_H - P_M;
    }
  };

  const kit: PortraitKit = {
    doc,
    page: () => page,
    regular,
    bold,
    italic,
    logo,
    y: () => y,
    move: (delta) => {
      y -= delta;
    },
    ensure,
    text: (value, options = {}) => {
      const size = options.size ?? 10;
      const font = options.font ?? regular;
      const x = options.x ?? P_M;
      const width = options.width ?? P_CONTENT - (x - P_M);
      const lines = wrap(value, font, size, width);
      for (const line of lines) {
        ensure(size + 4);
        const lineW = font.widthOfTextAtSize(line, size);
        const tx = options.align === 'center' ? x + (width - lineW) / 2 : options.align === 'right' ? x + width - lineW : x;
        page.drawText(line, { x: tx, y: y - size, size, font, color: options.color ?? COLORS.INK });
        y -= size + (options.gap ?? 3);
      }
    },
    box: (x, top, w, h, fill) => {
      page.drawRectangle({ x, y: top - h, width: w, height: h, ...(fill ? { color: fill } : {}), borderColor: COLORS.INK, borderWidth: 0.6 });
    },
    image: (png, x, top, w, h) => {
      const scale = Math.min(w / png.width, h / png.height);
      page.drawImage(png, { x: x + (w - png.width * scale) / 2, y: top - h + (h - png.height * scale) / 2, width: png.width * scale, height: png.height * scale });
    },
    pairs: (rows, labelW = 150) => {
      for (const [label, value] of rows) {
        const lines = wrap(value || '—', regular, 9, P_CONTENT - labelW - 8);
        const h = Math.max(16, lines.length * 11 + 5);
        ensure(h);
        kit.box(P_M, y, labelW, h, COLORS.SOFT);
        kit.box(P_M + labelW, y, P_CONTENT - labelW, h);
        page.drawText(winAnsiSafe(label), { x: P_M + 4, y: y - 11, size: 8.5, font: bold, color: COLORS.INK });
        lines.forEach((line, index) => page.drawText(line, { x: P_M + labelW + 4, y: y - 11 - index * 11, size: 9, font: regular, color: COLORS.INK }));
        y -= h;
      }
    },
    footer: (label, generatedAt) => {
      const pages = doc.getPages();
      pages.forEach((current, index) => {
        const text = winAnsiSafe(`${label} · Generado por SafeDoc el ${formatFormStamp(generatedAt)} · Página ${index + 1} de ${pages.length}`);
        current.drawText(text, { x: P_W - P_M - regular.widthOfTextAtSize(text, 6.5), y: P_M - 18, size: 6.5, font: regular, color: COLORS.MUTED });
      });
    },
  };
  return kit;
};

/** Encabezado del documento controlado: logo | titulo | codigo / vigencia / revision. */
export const drawPortraitHeader = (kit: PortraitKit, spec: { code: string; title: string; validFrom: string; revision: string }): void => {
  const top = kit.y();
  const h = 54;
  const logoW = 120;
  const metaW = 150;
  const titleW = P_CONTENT - logoW - metaW;
  kit.box(P_M, top, logoW, h);
  if (kit.logo) kit.image(kit.logo, P_M + 6, top - 6, logoW - 12, h - 12);
  kit.box(P_M + logoW, top, titleW, h, COLORS.NAVY);
  const title = winAnsiSafe(spec.title);
  const size = 12;
  kit.page().drawText(title, {
    x: P_M + logoW + (titleW - kit.bold.widthOfTextAtSize(title, size)) / 2,
    y: top - h / 2 - size / 3,
    size,
    font: kit.bold,
    color: COLORS.WHITE,
  });
  const rows: Array<[string, string]> = [['Código:', spec.code], ['Vigente a partir de:', spec.validFrom], ['No. de revisión:', spec.revision]];
  rows.forEach(([label, value], index) => {
    const rowTop = top - (h / 3) * index;
    const x = P_M + logoW + titleW;
    kit.box(x, rowTop, metaW * 0.55, h / 3);
    kit.box(x + metaW * 0.55, rowTop, metaW * 0.45, h / 3);
    kit.page().drawText(winAnsiSafe(label), { x: x + 3, y: rowTop - h / 3 + 6, size: 7, font: kit.regular, color: COLORS.INK });
    kit.page().drawText(winAnsiSafe(value), { x: x + metaW * 0.55 + 3, y: rowTop - h / 3 + 6, size: 7, font: kit.bold, color: COLORS.INK });
  });
  kit.move(h + 14);
};
