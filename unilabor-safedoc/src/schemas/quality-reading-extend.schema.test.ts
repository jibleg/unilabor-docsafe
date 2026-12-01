import { describe, expect, it } from 'vitest';
import { extendReadingDeadlineSchema } from './quality-reading.schema';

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
