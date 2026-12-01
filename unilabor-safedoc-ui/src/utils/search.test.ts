import { describe, expect, it } from 'vitest';
import { matchesSearch, normalizeSearch } from './search';

describe('normalizeSearch', () => {
  it('quita acentos, ñ y mayusculas y compacta espacios', () => {
    expect(normalizeSearch('  José  Núñez PÉREZ ')).toBe('jose nunez perez');
    expect(normalizeSearch(null)).toBe('');
  });
});

describe('matchesSearch', () => {
  it('encuentra con o sin acento, en cualquier campo', () => {
    expect(matchesSearch('jose', 'José Israel Blé')).toBe(true);
    expect(matchesSearch('Martínez', 'Javier Antonio Garcia Martinez')).toBe(true);
    expect(matchesSearch('nunez', null, 'María Núñez')).toBe(true);
    expect(matchesSearch('ramos', 'Wendy Vázquez')).toBe(false);
  });
  it('un termino vacio coincide con todo', () => {
    expect(matchesSearch('', 'cualquier cosa')).toBe(true);
    expect(matchesSearch('   ', null)).toBe(true);
  });
});
