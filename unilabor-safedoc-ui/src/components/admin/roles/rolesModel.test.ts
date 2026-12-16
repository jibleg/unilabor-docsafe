import { describe, expect, it } from 'vitest';
import type { RbacPermission, RbacRoleSummary } from '../../../types/models';
import { closureSignWarning, diffOf, groupByModule, shortRoleNames, suggestRoleCode, topicOf } from './rolesModel';

const role = (id: number, name: string, module_code: string | null = 'RH') => ({ id, name, module_code }) as RbacRoleSummary;

describe('rolesModel', () => {
  it('quita solo el prefijo común del módulo', () => {
    const names = shortRoleNames([role(1, 'RH · Editor'), role(2, 'RH · Consulta'), role(3, 'Jefatura · Turnos')]);
    expect([...names.values()]).toEqual(['Editor', 'Consulta', 'Jefatura · Turnos']);
  });

  it('pone primero el módulo del rol y al final lo que no tiene módulo', () => {
    const items = [role(1, 'a', null), role(2, 'b', 'ADMIN'), role(3, 'c', 'RH')];
    expect(groupByModule(items, 'RH').map(([code]) => code)).toEqual(['RH', 'ADMIN', 'GLOBAL']);
  });

  it('cuenta lo agregado y lo quitado', () => {
    expect(diffOf(['a', 'b'], new Set(['b', 'c', 'd']))).toEqual({ added: 2, removed: 1 });
  });

  it('propone el código sin acentos', () => {
    expect(suggestRoleCode('ANALYTICAL', 'Elabora · Química clínica')).toBe('ANALYTICAL_ELABORA_QUIMICA_CLINICA');
    expect(suggestRoleCode('', 'Auditor')).toBe('AUDITOR');
  });

  it('un permiso de tema desconocido muestra su recurso', () => {
    expect(topicOf({ code: 'RH.NUEVO.READ', resource: 'NUEVO' } as RbacPermission)).toBe('NUEVO');
    expect(topicOf({ code: 'RH.SELF.ALGO.READ', resource: 'SELF.ALGO' } as RbacPermission)).toBe('Lo propio');
  });

  it('avisa cuando un rol con firma del cierre no podría firmar', () => {
    const sign = 'ANALYTICAL.CLOSURE.REVIEW';
    expect(closureSignWarning('RH', new Set([sign]))).toMatch(/solo funcionan/);
    expect(closureSignWarning('ANALYTICAL', new Set([sign]))).toMatch(/ver «Cierre mensual»/);
    expect(closureSignWarning('ANALYTICAL', new Set([sign, 'ANALYTICAL.CLOSURE.READ']))).toBeNull();
    expect(closureSignWarning('ADMIN', new Set([sign]))).toBeNull();
    expect(closureSignWarning('RH', new Set())).toBeNull();
    expect(closureSignWarning('RH', new Set(['ANALYTICAL.CLOSURE.READ']))).toBeNull();
  });
});
