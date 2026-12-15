import { describe, expect, it } from 'vitest';
import { areaStyle } from './areaStyles';

describe('color por área', () => {
  it('cada área del catálogo se distingue de las demás', () => {
    const areas = ['Hematología', 'Coagulación', 'Química Clínica', 'Inmunología Especial'].map(areaStyle);
    expect(new Set(areas.map((a) => a.solid)).size).toBe(4);
    expect(new Set(areas.map((a) => a.icon)).size).toBe(4);
  });

  it('no depende de acentos ni mayúsculas', () => {
    expect(areaStyle('HEMATOLOGIA')).toEqual(areaStyle('Hematología'));
  });

  it('un área nueva siempre recibe el mismo color', () => {
    expect(areaStyle('Parasitología')).toEqual(areaStyle('Parasitología'));
  });
});
