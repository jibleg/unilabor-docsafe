import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildClosurePdf } from './closure-pdf';

describe('buildClosurePdf', () => {
  it('genera las dos hojas (por nivel y unificado) aun sin analitos', async () => {
    const pdf = await buildClosurePdf({
      branch_name: 'UNILABOR CIDE',
      area_name: 'Química Clínica',
      month: '2026-06',
      version: null,
      items: [],
      signatures: [],
      draft: true,
      generatedAt: new Date('2026-07-02T10:00:00Z'),
    });
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(2);
  });
});
