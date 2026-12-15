import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { SheetItem } from './capture.service';
import { buildClosurePdf, noDataNotes } from './closure-pdf';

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

  it('genera el PDF con un analito registrado sin datos', async () => {
    const pdf = await buildClosurePdf({
      branch_name: 'UNILABOR CIDE',
      area_name: 'Hematología',
      month: '2026-09',
      version: null,
      items: [NO_DATA_ITEM],
      signatures: [],
      draft: true,
      generatedAt: new Date('2026-10-02T10:00:00Z'),
    });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(2);
  });
});

const NO_DATA_ITEM = {
  branch_analyte_id: 1,
  analyte_name: 'Hemoglobina',
  area_name: 'Hematología',
  measurement_unit: null,
  level_count: 3,
  asset_label: null,
  is_active: true,
  analysts: [],
  limit: null,
  levels: [],
  status: 'missing',
  performance: null,
  control: null,
  warnings: [],
  followups: [],
  locked: false,
  window: null,
  no_data: {
    id: 7,
    reason: 'EQUIPMENT_DOWN',
    reason_label: 'Equipo fuera de servicio',
    explanation: 'Faltaba una pieza para el\n mantenimiento correctivo.',
    asset_label: 'A-HEM-001 · Analizador',
    recorded_by_name: 'Víctor Manuel',
    recorded_at: '2026-10-05T16:00:00Z',
  },
} satisfies SheetItem;

describe('noDataNotes', () => {
  it('agrupa los analitos con la misma justificación y arma la nota con motivo, explicación, equipo y quién lo registró', () => {
    expect(
      noDataNotes([
        NO_DATA_ITEM,
        { ...NO_DATA_ITEM, analyte_name: 'Hematocrito' },
        { ...NO_DATA_ITEM, analyte_name: 'RDW', no_data: { ...NO_DATA_ITEM.no_data, reason: 'OTHER', reason_label: 'Otro motivo', asset_label: null } },
        { ...NO_DATA_ITEM, analyte_name: 'VCM', no_data: null },
      ]),
    ).toEqual([
      'Sin datos — Hemoglobina, Hematocrito: Equipo fuera de servicio. Faltaba una pieza para el mantenimiento correctivo. Equipo: A-HEM-001 · Analizador. Registró Víctor Manuel el 05/10/2026.',
      'Sin datos — RDW: Otro motivo. Faltaba una pieza para el mantenimiento correctivo. Registró Víctor Manuel el 05/10/2026.',
    ]);
  });
});
