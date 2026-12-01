import { describe, expect, it } from 'vitest';
import { bulkExtendReadingDeadlineSchema, extendReadingDeadlineSchema } from './quality-reading.schema';

describe('extendReadingDeadlineSchema', () => {
  it('acepta horas como texto y motivo vacio', () => {
    const result = extendReadingDeadlineSchema.safeParse({ hours: '48', note: '' });
    expect(result.success).toBe(true);
    expect((result as any).data).toEqual({ hours: 48, note: undefined });
  });

  it('rechaza horas fuera de rango o no enteras', () => {
    expect(extendReadingDeadlineSchema.safeParse({ hours: 0 }).success).toBe(false);
    expect(extendReadingDeadlineSchema.safeParse({ hours: 721 }).success).toBe(false);
    expect(extendReadingDeadlineSchema.safeParse({ hours: 2.5 }).success).toBe(false);
    expect(extendReadingDeadlineSchema.safeParse({}).success).toBe(false);
  });

  it('recorta el motivo y rechaza mas de 500 caracteres', () => {
    expect((extendReadingDeadlineSchema.parse({ hours: 2, note: '  ok  ' }) as any).note).toBe('ok');
    expect(extendReadingDeadlineSchema.safeParse({ hours: 2, note: 'x'.repeat(501) }).success).toBe(false);
  });
});

describe('bulkExtendReadingDeadlineSchema', () => {
  it('acepta vencidas y sin firmar sin lista de lecturas', () => {
    expect(bulkExtendReadingDeadlineSchema.parse({ scope: 'expired', hours: '24' })).toEqual({
      scope: 'expired',
      hours: 24,
      note: undefined,
    });
    expect(bulkExtendReadingDeadlineSchema.safeParse({ scope: 'unsigned', hours: 72, note: 'Auditoria' }).success).toBe(true);
  });

  it('exige reading_ids (1..500, enteros positivos) en la seleccion y quita duplicados', () => {
    expect(bulkExtendReadingDeadlineSchema.safeParse({ scope: 'selected', hours: 24 }).success).toBe(false);
    expect(bulkExtendReadingDeadlineSchema.safeParse({ scope: 'selected', hours: 24, reading_ids: [] }).success).toBe(false);
    expect(bulkExtendReadingDeadlineSchema.safeParse({ scope: 'selected', hours: 24, reading_ids: [0] }).success).toBe(false);
    expect(bulkExtendReadingDeadlineSchema.safeParse({ scope: 'selected', hours: 24, reading_ids: [1.5] }).success).toBe(false);
    const tooMany = Array.from({ length: 501 }, (_, index) => index + 1);
    expect(bulkExtendReadingDeadlineSchema.safeParse({ scope: 'selected', hours: 24, reading_ids: tooMany }).success).toBe(false);
    const parsed = bulkExtendReadingDeadlineSchema.parse({ scope: 'selected', hours: 24, reading_ids: [3, 3, 7] }) as any;
    expect(parsed.reading_ids).toEqual([3, 7]);
  });

  it('aplica las mismas reglas de horas y motivo que la individual', () => {
    expect(bulkExtendReadingDeadlineSchema.safeParse({ scope: 'expired', hours: 0 }).success).toBe(false);
    expect(bulkExtendReadingDeadlineSchema.safeParse({ scope: 'expired', hours: 721 }).success).toBe(false);
    expect(bulkExtendReadingDeadlineSchema.safeParse({ scope: 'expired', hours: 2, note: 'x'.repeat(501) }).success).toBe(false);
    expect(bulkExtendReadingDeadlineSchema.safeParse({ scope: 'todos', hours: 2 }).success).toBe(false);
  });
});
