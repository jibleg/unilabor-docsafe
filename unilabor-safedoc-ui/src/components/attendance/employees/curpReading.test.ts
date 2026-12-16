import { describe, expect, it } from 'vitest';
import { readCurpLines } from './curpReading';

const CURP = 'HEGG560427MVZRRL04';
const PDF = ['PRESENTE', 'ROSA HERNANDEZ SOLIS', 'SECRETARIA DE GOBERNACIÓN', 'Clave:', CURP, 'Nombre', 'GLORIA HERNANDEZ GARCIA'];

describe('CURP en el PDF', () => {
  it('lee la constancia y tolera una palabra distinta en el nombre', () => {
    expect(readCurpLines(PDF, 'Gloria Hernández García')).toEqual({ curp: CURP, matchesName: true });
    expect(readCurpLines(PDF, 'Ma. Gloria Hernández García')).toEqual({ curp: CURP, matchesName: true });
  });
  it('no mezcla palabras de renglones distintos', () => {
    expect(readCurpLines(PDF, 'Gloria Solis Presente').matchesName).toBe(false);
  });
  it('toma la vigente cuando hay una CURP anterior asociada por corrección', () => {
    const corrected = [...PDF, 'CURP Certificada', 'HEGG560427MVZRRL12', "CURP's asociadas por corrección"];
    expect(readCurpLines(corrected, 'Gloria Hernández García').curp).toBe(CURP);
  });
  it('explica por qué no se pudo leer', () => {
    expect(() => readCurpLines(['', ' '], 'Ana López')).toThrow('escaneada');
    expect(() => readCurpLines(['Factura'], 'Ana López')).toThrow('no trae una CURP');
    expect(() => readCurpLines([CURP, 'LOAA800101MDFPNN05'], 'Ana López')).toThrow('más de una');
  });
});
