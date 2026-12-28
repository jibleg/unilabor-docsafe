import { describe, expect, it } from 'vitest';
import type { DraftEvaluation, GridDay } from '../../../../../types/vacations';
import type { Semester } from '../../../../../types/vacations';
import { COLLECTIVE_DAY_MESSAGE } from '../../vacationFormat';
import { closedNotice, dayClickAction, furthestReachable, reasonIsValid, requestPeriod, stepIssue, type WizardState } from './wizardLogic';

const evaluation = (errors: string[] = []): DraftEvaluation => ({ errors, warnings: [] }) as unknown as DraftEvaluation;

const ready: WizardState = {
  semesterId: 1,
  requestOpen: true,
  privileged: false,
  closedNotice: 'Recursos Humanos aún no abre el periodo para solicitar vacaciones.',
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
  dailyLimit: { max: 0, action: 'block' as const, full: new Set<string>(), requested: new Set<string>() },
  ...over,
});

describe('stepIssue', () => {
  it('pide periodo, días, revisión sin errores y firma', () => {
    expect(stepIssue('semester', { ...ready, semesterId: null })).toBe('Recursos Humanos aún no habilita un periodo.');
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
  it('explica por qué no se toca un colectivo e ignora los días en análisis', () => {
    expect(dayClickAction('2027-01-04', day('2027-01-04'), context({ collective: new Set(['2027-01-04']), kind: 'force_majeure' }))).toEqual({
      type: 'error',
      message: COLLECTIVE_DAY_MESSAGE,
    });
    expect(dayClickAction('2027-01-04', day('2027-01-04'), context({ pending: new Set(['2027-01-04']) }))).toEqual({ type: 'ignore' });
  });

  it('bloqueo de DG solo para quien tiene privilegio', () => {
    expect(dayClickAction('2027-01-04', day('2027-01-04', true), context()).type).toBe('error');
    expect(dayClickAction('2027-01-04', day('2027-01-04', true), context({ privileged: true }))).toEqual({ type: 'toggleAdd' });
  });

  it('un festivo no se elige, ni con privilegio; si ya estaba aprobado sí se puede quitar', () => {
    const date = '2027-03-15';
    const holiday = { ...day(date), holiday: 'Natalicio de Benito Juárez' };
    for (const privileged of [false, true]) {
      expect(dayClickAction(date, holiday, context({ privileged }))).toEqual({
        type: 'error',
        message: 'Natalicio de Benito Juárez: es descanso obligatorio por ley, no necesitas pedirlo.',
      });
    }
    expect(dayClickAction(date, holiday, context({ approved: new Set([date]), kind: 'force_majeure' }))).toEqual({ type: 'toggleRemove' });
  });

  it('un día aprobado solo se quita en un cambio', () => {
    const approved = new Set(['2027-01-04']);
    expect(dayClickAction('2027-01-04', day('2027-01-04'), context({ approved })).type).toBe('error');
    expect(dayClickAction('2027-01-04', day('2027-01-04'), context({ approved, kind: 'force_majeure' }))).toEqual({ type: 'toggleRemove' });
  });

  describe('periodo que habilita RH', () => {
    const item = (id: number, start: string, end: string, status: Semester['window_status'], today = false) => ({
      semester: { id, start_date: start, end_date: end, window_status: status, window_open_today: today } as Semester,
    });
    const s1 = item(1, '2027-01-01', '2027-06-30', 'draft');
    const s2 = item(2, '2027-07-01', '2027-12-31', 'draft');

    it('toma el semestre con la ventana abierta hoy', () => {
      const period = requestPeriod([s1, item(2, '2027-07-01', '2027-12-31', 'open', true)], '2027-05-10');
      expect(period?.item.semester.id).toBe(2);
      expect(period?.open).toBe(true);
    });

    it('sin ventana abierta usa el semestre en curso, sin permitir solicitar', () => {
      const period = requestPeriod([s1, s2], '2027-03-01');
      expect(period).toMatchObject({ item: { semester: { id: 1 } }, open: false });
      expect(requestPeriod([s1, s2], '2028-03-01')).toBeNull();
    });

    it('sin periodo abierto la solicitud no avanza; con privilegio o por fuerza mayor sí', () => {
      expect(stepIssue('semester', { ...ready, requestOpen: false })).toMatch(/aún no abre/);
      expect(stepIssue('semester', { ...ready, requestOpen: false, privileged: true })).toBeNull();
      expect(stepIssue('semester', { ...ready, requestOpen: false, kind: 'force_majeure' })).toBeNull();
      expect(stepIssue('semester', { ...ready, semesterId: null })).toMatch(/habilita/);
    });

    it('el aviso dice cuándo abre o cerró la ventana publicada', () => {
      const sem = (status: Semester['window_status']) =>
        ({
          window_status: status,
          window_opens_on: '2026-12-09',
          window_closes_on: '2026-12-19',
          window2_opens_on: '2026-12-21',
          window2_closes_on: '2027-01-17',
        }) as Semester;
      expect(closedNotice(sem('open'), '2026-12-08')).toBe('La ventana para solicitar vacaciones abre el 09/12/2026.');
      expect(closedNotice(sem('open'), '2026-12-20')).toBe('La 2.ª subventana para solicitar vacaciones abre el 21/12/2026.');
      expect(closedNotice(sem('open'), '2027-01-18')).toBe('La ventana para solicitar vacaciones cerró el 17/01/2027.');
      expect(closedNotice(sem('draft'), '2026-12-08')).toMatch(/aún no abre/);
      expect(closedNotice(sem('closed'), '2026-12-08')).toMatch(/ya cerró/);
    });
  });
});

describe('dayClickAction · límite por día', () => {
  const date = '2027-04-05';
  const dailyLimit = { max: 3, action: 'block' as 'block' | 'warn', full: new Set([date]), requested: new Set(['2027-04-07']) };

  it('avisa y no elige el día lleno', () => {
    expect(dayClickAction(date, day(date), context({ dailyLimit }))).toEqual({
      type: 'error',
      message: 'Este día ya alcanzó el límite de 3 colaboradores de vacaciones. Elige otra fecha.',
    });
    expect(dayClickAction('2027-04-06', day('2027-04-06'), context({ dailyLimit }))).toEqual({ type: 'toggleAdd' });
  });

  it('lleno solo por solicitudes sin resolver: avisa y sí se elige', () => {
    expect(dayClickAction('2027-04-07', day('2027-04-07'), context({ dailyLimit }))).toEqual({
      type: 'toggleAdd',
      warning: 'Con las solicitudes por resolver, este día llega al límite de 3 colaboradores. Puedes solicitarlo; RH decide.',
    });
  });

  it('con privilegio o en modo «Advertir» sí se elige, con aviso', () => {
    const allowed = { type: 'toggleAdd', warning: 'Este día ya alcanzó el límite de 3 colaboradores de vacaciones. Puedes solicitarlo; RH decide.' };
    expect(dayClickAction(date, day(date), context({ dailyLimit, privileged: true }))).toEqual(allowed);
    expect(dayClickAction(date, day(date), context({ dailyLimit: { ...dailyLimit, action: 'warn' } }))).toEqual(allowed);
  });
});
