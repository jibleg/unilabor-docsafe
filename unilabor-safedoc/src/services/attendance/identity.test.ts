import { describe, expect, it } from 'vitest';
import { isValidCurp, isValidEmployerRegistration, isValidTaxId, maskCurp, normalizeCurp } from './identity';

describe('CURP', () => {
  // Ejemplo publico de la documentacion de RENAPO.
  const sample = 'HEGG560427MVZRRL04';
  it('valida formato y digito verificador', () => {
    expect(isValidCurp(sample)).toBe(true);
    expect(isValidCurp(`${sample.slice(0, 17)}5`)).toBe(false);
    expect(isValidCurp(sample.replace('VZ', 'ZZ'))).toBe(false);
    expect(isValidCurp(sample.slice(0, 17))).toBe(false);
  });
  it('normaliza y oculta', () => {
    expect(normalizeCurp(' hegg560427-mvzrrl04 ')).toBe(sample);
    expect(maskCurp(sample)).toBe('HEGG••••••••••••04');
    expect(maskCurp(null)).toBeNull();
  });
});

describe('patron', () => {
  it('RFC segun el tipo de persona', () => {
    expect(isValidTaxId('GODE561231GR8', 'individual')).toBe(true);
    expect(isValidTaxId('GODE561231GR8', 'company')).toBe(false);
    expect(isValidTaxId('ABC010101AB1', 'company')).toBe(true);
    expect(isValidTaxId('ABC011301AB1', 'company')).toBe(false);
  });
  it('registro patronal', () => {
    expect(isValidEmployerRegistration('Y1234567890')).toBe(true);
    expect(isValidEmployerRegistration('123')).toBe(false);
  });
});
