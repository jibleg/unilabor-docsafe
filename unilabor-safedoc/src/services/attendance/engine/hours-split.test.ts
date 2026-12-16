import { describe, expect, it } from 'vitest';
import { calculateDay, splitHours, type DayInput, type EnginePunch, type PunchType } from './day-calculator';
import { resolveDay, type EngineShift } from './schedule';
import { DEFAULT_ATTENDANCE_SETTINGS, weeklyHoursLimit } from './settings';
import { dateToLocalMs } from './time';
import { globalRuleOn, ownRuleOn } from '../overtime-rules.service';

const DAY = '2027-01-04';
const shift: EngineShift = { id: 1, name: 'Oficina', startTime: '08:00', endTime: '16:00', breakMinutes: 30, flexible: false, isActive: true };
let ref = 0;
const punch = (hhmm: string, type: PunchType | null = null): EnginePunch => {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return { ref: ++ref, at: dateToLocalMs(DAY) + (h * 60 + m) * 60_000, type, reviewStatus: 'none' };
};
const run = (punches: EnginePunch[], extra: Partial<DayInput> = {}, breakMode: 'fixed' | 'punches' = 'fixed', shiftId: number | null = 1) =>
  calculateDay({
    workDate: DAY,
    plan: resolveDay(
      [{ id: 1, shiftId, startDate: DAY, endDate: DAY, repeatsWeekly: false, weekInterval: 1, weekdays: [] }],
      new Map([[1, { ...shift, breakMode }]]), DAY, 'sunday',
    ),
    hasSchedule: true, isHoliday: false, punches, fullDayIncident: null, authorizedOvertimeHours: 0,
    settings: DEFAULT_ATTENDANCE_SETTINGS, ...extra,
  });

describe('horas ordinarias, extra y excedente', () => {
  it('siempre suman lo trabajado', () => {
    for (const [worked, expected, authorized, rule] of [[10.37, 7.5, 1.25, 'authorized'], [10.37, 7.5, 9, 'authorized'], [10.37, 7.5, 0, 'automatic'], [6, 7.5, 2, 'authorized']] as const) {
      const hours = splitHours(worked, expected, authorized, rule, 30);
      expect((hours.ordinary ?? 0) + hours.overtime + hours.unauthorized).toBeCloseTo(worked, 2);
    }
  });

  it('salida posterior a la ventana: se registra; sin autorizacion el dia conserva su resultado', () => {
    const day = run([punch('08:00'), punch('18:00')]);
    expect(day).toMatchObject({ dayResult: 'absent', reason: 'exit_after_window', workedHours: 9.5, ordinaryHours: 7.5, overtimeHours: 0, unauthorizedHours: 2 });
    expect(day.clockOutAt).not.toBeNull();
  });

  it('con autorizacion o regla automatica esa salida vale', () => {
    expect(run([punch('08:00'), punch('18:00')], { authorizedOvertimeHours: 1.5 })).toMatchObject({ dayResult: 'present', overtimeHours: 1.5, unauthorizedHours: 0.5 });
    expect(run([punch('08:00'), punch('18:00')], { overtimeRule: 'automatic' })).toMatchObject({ dayResult: 'present', overtimeHours: 2, unauthorizedHours: 0 });
  });

  it('la regla automatica ignora excedentes menores al minimo', () => {
    expect(run([punch('08:00'), punch('16:15')], { overtimeRule: 'automatic' })).toMatchObject({ overtimeHours: 0, unauthorizedHours: 0.25 });
  });

  it('una checada a media jornada no se toma como salida', () => {
    expect(run([punch('08:00'), punch('12:00')])).toMatchObject({ clockOutAt: null, reason: 'missing_exit' });
  });

  it('festivo y descanso trabajados cuentan como excedente u hora extra', () => {
    const punches = () => [punch('08:00'), punch('12:00')];
    expect(run(punches(), { isHoliday: true })).toMatchObject({ dayResult: 'holiday', workedHours: 4, ordinaryHours: 0, unauthorizedHours: 4 });
    expect(run(punches(), { authorizedOvertimeHours: 4 }, 'fixed', null)).toMatchObject({ dayResult: 'rest_day', overtimeHours: 4, unauthorizedHours: 0 });
    expect(run(punches(), { isHoliday: true, fullDayIncident: { id: 9, code: 'holiday_worked', countsAsAttendance: true } }))
      .toMatchObject({ dayResult: 'incident', ordinaryHours: 4, unauthorizedHours: 0 });
  });

  it('descanso por checadas; sin ellas descuenta el fijo y si falta una queda en revision', () => {
    expect(run([punch('08:00'), punch('12:00', 'break_start'), punch('13:00', 'break_end'), punch('16:00')], {}, 'punches')).toMatchObject({ workedHours: 7, breakMinutes: 60, hasPendingReview: false });
    expect(run([punch('08:00'), punch('16:00')], {}, 'punches')).toMatchObject({ workedHours: 7.5, breakMinutes: 30 });
    expect(run([punch('08:00'), punch('12:00', 'break_start'), punch('16:00')], {}, 'punches')).toMatchObject({ breakMinutes: 30, hasPendingReview: true });
    expect(run([punch('08:00'), punch('12:00', 'break_start'), punch('13:00', 'break_end'), punch('16:00')])).toMatchObject({ breakMinutes: 30 });
  });
});

describe('reglas con vigencia', () => {
  it('la global aplica desde el dia del cambio', () => {
    const changes = [{ previous: 'authorized', value: 'automatic', date: '2027-02-01' }, { previous: 'automatic', value: 'authorized', date: '2027-03-01' }] as const;
    expect(globalRuleOn(changes, 'authorized', '2027-01-31')).toBe('authorized');
    expect(globalRuleOn(changes, 'authorized', '2027-02-01')).toBe('automatic');
    expect(globalRuleOn(changes, 'authorized', '2027-03-05')).toBe('authorized');
    expect(globalRuleOn([], 'automatic', '2020-01-01')).toBe('automatic');
  });

  it('la propia manda desde su fecha y puede volver a la global', () => {
    const rules = [{ rule: 'global', startDate: '2027-03-01' }, { rule: 'automatic', startDate: '2027-02-01' }] as const;
    expect(ownRuleOn(rules, '2027-01-31')).toBe('global');
    expect(ownRuleOn(rules, '2027-02-10')).toBe('automatic');
    expect(ownRuleOn(rules, '2027-03-01')).toBe('global');
  });

  it('limite semanal por año', () => {
    expect([2025, 2026, 2027, 2030, 2035].map((year) => weeklyHoursLimit(DEFAULT_ATTENDANCE_SETTINGS, year))).toEqual([48, 48, 46, 40, 40]);
  });
});
