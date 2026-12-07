import { describe, expect, it } from 'vitest';
import type { DraftEvaluation, GridDay } from '../../../../../types/vacations';
import { dayClickAction, furthestReachable, reasonIsValid, stepIssue, type WizardState } from './wizardLogic';

const evaluation = (errors: string[] = []): DraftEvaluation => ({ errors, warnings: [] }) as unknown as DraftEvaluation;

const ready: WizardState = {
  semesterId: 1,
  kind: 'request',
  chosen: 2,
  previewLoading: false,
  previewError: '',
  evaluation: evaluation(),
  reason: '',
  signature: 'data:image/png;base64,x',
};

const day = (date: string, dg = false): GridDay => ({
  date,
  holiday: null,
  adjacent: null,
  marks: dg ? [{ kind: 'dg_blocked', label: 'DG', positionKeys: null, branchIds: null }] : [],
});

const context = (over: Partial<Parameters<typeof dayClickAction>[2]> = {}) => ({
  kind: 'request' as const,
  privileged: false,
  approved: new Set<string>(),
  collective: new Set<string>(),
  pending: new Set<string>(),
  ...over,
});

describe('stepIssue', () => {
  it('pide semestre, días, revisión sin errores y firma', () => {
    expect(stepIssue('semester', { ...ready, semesterId: null })).toBe('Elige un semestre.');
    expect(stepIssue('days', { ...ready, chosen: 0 })).toBe('Elige al menos un día.');
    expect(stepIssue('review', { ...ready, previewLoading: true })).toBe('Revisando fechas…');
    expect(stepIssue('review', { ...ready, evaluation: evaluation(['Sin cupo']) })).toMatch(/Corrige/);
    expect(stepIssue('review', { ...ready, previewError: 'Falló' })).toBe('Falló');
    expect(stepIssue('sign', { ...ready, signature: null })).toBe('Falta tu firma.');
    expect(stepIssue('sign', ready)).toBeNull();
  });

  it('exige motivo de 5 caracteres solo por fuerza mayor', () => {
    expect(reasonIsValid('request', '')).toBe(true);
    expect(reasonIsValid('force_majeure', 'abc')).toBe(false);
    expect(stepIssue('sign', { ...ready, kind: 'force_majeure', reason: 'Enfermedad' })).toBeNull();
    expect(stepIssue('sign', { ...ready, kind: 'force_majeure' })).toBe('Escribe el motivo.');
  });
});

describe('furthestReachable', () => {
  it('se detiene en el primer paso incompleto', () => {
    expect(furthestReachable(4, ready)).toBe(4);
    expect(furthestReachable(4, { ...ready, chosen: 0 })).toBe(1);
    expect(furthestReachable(1, { ...ready, chosen: 0 })).toBe(1);
  });
});

describe('dayClickAction', () => {
  it('ignora colectivos y días en análisis', () => {
    expect(dayClickAction('2027-01-04', day('2027-01-04'), context({ collective: new Set(['2027-01-04']) }))).toEqual({ type: 'ignore' });
    expect(dayClickAction('2027-01-04', day('2027-01-04'), context({ pending: new Set(['2027-01-04']) }))).toEqual({ type: 'ignore' });
  });

  it('bloqueo de DG solo para quien tiene privilegio', () => {
    expect(dayClickAction('2027-01-04', day('2027-01-04', true), context()).type).toBe('error');
    expect(dayClickAction('2027-01-04', day('2027-01-04', true), context({ privileged: true }))).toEqual({ type: 'toggleAdd' });
  });

  it('un día aprobado solo se quita en un cambio', () => {
    const approved = new Set(['2027-01-04']);
    expect(dayClickAction('2027-01-04', day('2027-01-04'), context({ approved })).type).toBe('error');
    expect(dayClickAction('2027-01-04', day('2027-01-04'), context({ approved, kind: 'force_majeure' }))).toEqual({ type: 'toggleRemove' });
  });
});
