import type { AttendanceSettings, OvertimeRule } from './settings';
import { segmentHours, type DayPlan, type DaySegment } from './schedule';
import {
  MS_PER_HOUR,
  MS_PER_MINUTE,
  dateToLocalMs,
  roundTo,
  timeToMinutes,
  type DateString,
  type LocalMs,
} from './time';

/**
 * Calculo del resultado de UN dia para UN colaborador. PURO y deterministico:
 * mismas entradas => mismo resultado, de modo que el recalculo es idempotente.
 */

export type DayResult =
  | 'present'
  | 'late'
  | 'absent'
  | 'partial_absence'
  | 'early_departure'
  | 'incident'
  | 'rest_day'
  | 'holiday'
  | 'no_schedule';

export type PunchType = 'in' | 'out' | 'break_start' | 'break_end';
export type ReviewStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface EnginePunch {
  /** Referencia opaca (id de la checada) para devolver cual fue entrada/salida. */
  ref: number;
  at: LocalMs;
  type: PunchType | null;
  reviewStatus: ReviewStatus;
}

export interface FullDayIncident {
  id: number;
  code: string;
  countsAsAttendance: boolean;
}

export interface DayInput {
  workDate: DateString;
  plan: DayPlan;
  hasSchedule: boolean;
  isHoliday: boolean;
  /** Checadas ya dentro de la ventana del dia (ver `dayWindow`). */
  punches: readonly EnginePunch[];
  fullDayIncident: FullDayIncident | null;
  /** Horas extra autorizadas por incidencias de tipo horas para este dia. */
  authorizedOvertimeHours: number;
  /** Regla de horas extra vigente ese dia para el colaborador; si falta, la global de los ajustes. */
  overtimeRule?: OvertimeRule;
  settings: AttendanceSettings;
}

export interface BreakInterval {
  startAt: LocalMs;
  endAt: LocalMs;
}

export interface SegmentDetail {
  shiftId: number;
  name: string;
  expectedStart: string;
  expectedEnd: string;
  clockInRef: number | null;
  clockOutRef: number | null;
  clockInAt: LocalMs | null;
  clockOutAt: LocalMs | null;
  lateMinutes: number;
  earlyDepartureMinutes: number;
  hours: number | null;
  breakMinutes: number | null;
  breaks: BreakInterval[];
  hasPunches: boolean;
}

export interface DayCalculation {
  workDate: DateString;
  dayResult: DayResult;
  /** Primer segmento esperado (para mostrar). */
  expectedStartMinute: number | null;
  expectedEndMinute: number | null;
  clockInRef: number | null;
  clockOutRef: number | null;
  clockInAt: LocalMs | null;
  clockOutAt: LocalMs | null;
  lateMinutes: number;
  earlyDepartureMinutes: number;
  workedHours: number | null;
  /** workedHours = ordinaryHours + overtimeHours + unauthorizedHours. */
  ordinaryHours: number | null;
  overtimeHours: number;
  /** Tiempo sobre el turno que la regla vigente no reconoce como extra. */
  unauthorizedHours: number;
  breakMinutes: number | null;
  incidentId: number | null;
  hasPendingReview: boolean;
  /** Motivo legible del resultado, util para depurar y mostrar. */
  reason: string;
  segments: SegmentDetail[];
}

export interface DayWindow {
  from: LocalMs;
  to: LocalMs;
}

/**
 * Ventana de checadas de un dia laboral: desde el corte del dia hasta el mismo
 * corte del dia siguiente. Si el primer tramo cruza medianoche (turno nocturno)
 * la ventana va de 12:00 a 12:00 del dia siguiente.
 */
export const dayWindow = (
  workDate: DateString,
  cutoffTime: string,
  firstSegmentCrossesMidnight: boolean,
): DayWindow => {
  const midnight = dateToLocalMs(workDate);
  const offsetMinutes = firstSegmentCrossesMidnight ? 12 * 60 : timeToMinutes(cutoffTime);
  const from = midnight + offsetMinutes * MS_PER_MINUTE;
  return { from, to: from + 24 * MS_PER_HOUR };
};

/**
 * Descarta checadas rechazadas y colapsa las que caen dentro de la ventana de
 * rebote respecto a la ultima conservada (se queda la primera del grupo).
 */
export const normalizePunches = (
  punches: readonly EnginePunch[],
  debounceSeconds: number,
): EnginePunch[] => {
  const sorted = punches
    .filter((punch) => punch.reviewStatus !== 'rejected')
    .slice()
    .sort((a, b) => a.at - b.at || a.ref - b.ref);

  if (debounceSeconds <= 0) return sorted;

  const kept: EnginePunch[] = [];
  for (const punch of sorted) {
    const last = kept[kept.length - 1];
    if (last && punch.at - last.at < debounceSeconds * 1000) continue;
    kept.push(punch);
  }
  return kept;
};

export interface PunchPair {
  entry: EnginePunch | null;
  exit: EnginePunch | null;
  /** La salida es posterior a la ventana de salida del turno. */
  exitAfterWindow?: boolean;
}

/**
 * Entrada = primera 'in' (o sin tipo); si no hay, la primera checada.
 * Salida = ultima 'out' (o sin tipo); si no hay y hay mas de una checada, la
 * ultima. La salida se descarta si no es estrictamente posterior a la entrada.
 */
export const pairPunches = (punches: readonly EnginePunch[]): PunchPair => {
  const ordered = punches
    .filter((punch) => punch.type !== 'break_start' && punch.type !== 'break_end')
    .slice()
    .sort((a, b) => a.at - b.at);
  if (ordered.length === 0) return { entry: null, exit: null };

  const entries = ordered.filter((punch) => punch.type === 'in' || punch.type === null);
  const exits = ordered.filter((punch) => punch.type === 'out' || punch.type === null);

  const entry = entries[0] ?? ordered[0] ?? null;
  let exit = exits[exits.length - 1] ?? null;
  if (!exit && ordered.length > 1) {
    exit = ordered[ordered.length - 1] ?? null;
  }
  if (entry && exit && exit.at <= entry.at) {
    exit = null;
  }
  return { entry, exit };
};

/** Reparte las checadas entre tramos usando el punto medio entre tramo y tramo. */
export const splitBySegment = (
  punches: readonly EnginePunch[],
  segments: readonly DaySegment[],
  midnight: LocalMs,
): EnginePunch[][] => {
  const groups: EnginePunch[][] = segments.map(() => []);
  if (segments.length === 0) return groups;

  const boundaries: number[] = [];
  for (let index = 0; index < segments.length - 1; index += 1) {
    const current = segments[index] as DaySegment;
    const next = segments[index + 1] as DaySegment;
    boundaries.push(midnight + ((current.endMinute + next.startMinute) / 2) * MS_PER_MINUTE);
  }

  for (const punch of punches) {
    let target = segments.length - 1;
    for (let index = 0; index < boundaries.length; index += 1) {
      if (punch.at < (boundaries[index] as number)) {
        target = index;
        break;
      }
    }
    (groups[target] as EnginePunch[]).push(punch);
  }
  return groups;
};

/**
 * Entrada y salida de UN tramo segun las ventanas de checada de su turno:
 *  - entrada = primera checada (sin tipo o 'in') en [inicio - antes, inicio + despues];
 *  - salida  = ultima checada (sin tipo o 'out') en [fin - antes, fin + despues],
 *    estrictamente posterior a la entrada si la hay.
 * Si nadie salio dentro de la ventana pero hay una checada posterior, esa es la
 * salida real: se registra y se marca `exitAfterWindow`. Las demas checadas fuera
 * de las ventanas no cuentan. Un tramo flexible (sin horas fijas) conserva la
 * regla general primera/ultima.
 */
export const pairForSegment = (
  group: readonly EnginePunch[],
  segment: DaySegment,
  midnight: LocalMs,
): PunchPair => {
  if (segment.flexible) return pairPunches(group);
  const ordered = group
    .filter((punch) => punch.type !== 'break_start' && punch.type !== 'break_end')
    .slice()
    .sort((a, b) => a.at - b.at);
  const at = (minute: number): LocalMs => midnight + minute * MS_PER_MINUTE;
  const entryFrom = at(segment.startMinute - segment.entryBeforeMin);
  const entryTo = at(segment.startMinute + segment.entryAfterMin);
  const exitFrom = at(segment.endMinute - segment.exitBeforeMin);
  const exitTo = at(segment.endMinute + segment.exitAfterMin);

  const entry =
    ordered.find((punch) => (punch.type === 'in' || punch.type === null) && punch.at >= entryFrom && punch.at <= entryTo) ?? null;
  const exits = ordered.filter(
    (punch) => (punch.type === 'out' || punch.type === null) && punch.at >= exitFrom && punch.at <= exitTo && (!entry || punch.at > entry.at),
  );
  const exit = exits[exits.length - 1] ?? null;
  if (exit || !entry) return { entry, exit };
  const later = ordered.filter((punch) => (punch.type === 'out' || punch.type === null) && punch.at > exitTo && punch.at > entry.at);
  const lateExit = later[later.length - 1] ?? null;
  return lateExit ? { entry, exit: lateExit, exitAfterWindow: true } : { entry, exit: null };
};

/**
 * Descansos checados (inicio/fin) dentro de la estancia. Un inicio sin fin, o al
 * reves, no se puede medir: `incomplete`.
 */
export const pairBreaks = (
  group: readonly EnginePunch[],
  from: LocalMs,
  to: LocalMs,
): { breaks: BreakInterval[]; incomplete: boolean } => {
  const ordered = group
    .filter((punch) => (punch.type === 'break_start' || punch.type === 'break_end') && punch.at > from && punch.at < to)
    .slice()
    .sort((a, b) => a.at - b.at);
  const breaks: BreakInterval[] = [];
  let start: EnginePunch | null = null;
  let incomplete = false;
  for (const punch of ordered) {
    if (punch.type === 'break_start') {
      if (start) incomplete = true;
      start = punch;
    } else if (start) {
      breaks.push({ startAt: start.at, endAt: punch.at });
      start = null;
    } else {
      incomplete = true;
    }
  }
  return { breaks, incomplete: incomplete || start !== null };
};

/** Reparte las horas trabajadas en ordinarias, extra y excedente sin autorizar. Siempre suman lo trabajado. */
export const splitHours = (
  worked: number | null,
  expected: number,
  authorized: number,
  rule: OvertimeRule,
  minimumMinutes: number,
): { ordinary: number | null; overtime: number; unauthorized: number } => {
  if (worked === null) return { ordinary: null, overtime: 0, unauthorized: 0 };
  const surplus = roundTo(Math.max(0, worked - expected), 2);
  const automatic = rule === 'automatic' && surplus * 60 >= minimumMinutes;
  const overtime = automatic ? surplus : roundTo(Math.min(authorized, surplus), 2);
  return {
    ordinary: roundTo(worked - surplus, 2),
    overtime,
    unauthorized: roundTo(surplus - overtime, 2),
  };
};

const formatMinute = (minute: number): string => {
  const normalized = minute % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
};

const baseCalculation = (input: DayInput): DayCalculation => {
  const first = input.plan.segments[0] ?? null;
  const last = input.plan.segments[input.plan.segments.length - 1] ?? null;
  return {
    workDate: input.workDate,
    dayResult: 'present',
    expectedStartMinute: first ? first.startMinute : null,
    expectedEndMinute: last ? last.endMinute : null,
    clockInRef: null,
    clockOutRef: null,
    clockInAt: null,
    clockOutAt: null,
    lateMinutes: 0,
    earlyDepartureMinutes: 0,
    workedHours: null,
    ordinaryHours: null,
    overtimeHours: 0,
    unauthorizedHours: 0,
    breakMinutes: null,
    incidentId: null,
    hasPendingReview: false,
    reason: '',
    segments: [],
  };
};

/** Codigos de incidencia que autorizan el trabajo del dia completo (p. ej. festivo trabajado). */
const WORK_AUTHORIZING_INCIDENTS = new Set(['holiday_worked']);

export const calculateDay = (input: DayInput): DayCalculation => {
  const { settings } = input;
  const overtimeRule = input.overtimeRule ?? settings.overtime_rule;
  const applyHours = (expectedHours: number): void => {
    const hours = splitHours(result.workedHours, expectedHours, input.authorizedOvertimeHours, overtimeRule, settings.overtime_min_minutes);
    result.ordinaryHours = hours.ordinary;
    result.overtimeHours = hours.overtime;
    result.unauthorizedHours = hours.unauthorized;
  };
  const result = baseCalculation(input);
  const punches = normalizePunches(input.punches, settings.punch_debounce_seconds);
  result.hasPendingReview = punches.some((punch) => punch.reviewStatus === 'pending');

  // Con horario fijo, entrada/salida salen de las ventanas de cada tramo; sin tramos (descanso, festivo) rige primera/ultima.
  const midnight = dateToLocalMs(input.workDate);
  const useWindows = input.plan.segments.length > 0 && !input.isHoliday;
  const groups = splitBySegment(punches, input.plan.segments, midnight);
  const segmentPairs = input.plan.segments.map((segment, index) => pairForSegment(groups[index] ?? [], segment, midnight));
  const overall: PunchPair = useWindows
    ? {
        entry: segmentPairs.map((pair) => pair.entry).find((punch) => punch !== null) ?? null,
        exit: [...segmentPairs].reverse().map((pair) => pair.exit).find((punch) => punch !== null) ?? null,
      }
    : pairPunches(punches);
  result.clockInRef = overall.entry?.ref ?? null;
  result.clockOutRef = overall.exit?.ref ?? null;
  result.clockInAt = overall.entry?.at ?? null;
  result.clockOutAt = overall.exit?.at ?? null;
  if (overall.entry && overall.exit) {
    result.workedHours = roundTo(Math.max(0, (overall.exit.at - overall.entry.at) / MS_PER_HOUR), 2);
  }

  const plannedHours = input.isHoliday ? 0 : input.plan.segments.reduce((sum, segment) => sum + segmentHours(segment), 0);

  // 1. Incidencia autorizada de dia completo: gana sobre todo lo demas.
  if (input.fullDayIncident) {
    result.dayResult = 'incident';
    result.incidentId = input.fullDayIncident.id;
    result.reason = `incident:${input.fullDayIncident.code}`;
    const authorizesWork = WORK_AUTHORIZING_INCIDENTS.has(input.fullDayIncident.code);
    applyHours(authorizesWork ? Math.max(0, (result.workedHours ?? 0) - input.authorizedOvertimeHours) : plannedHours);
    return result;
  }

  // 2. Nunca se le programo horario.
  if (!input.hasSchedule) {
    result.dayResult = 'no_schedule';
    result.reason = 'no_schedule';
    applyHours(Math.max(0, (result.workedHours ?? 0) - input.authorizedOvertimeHours));
    return result;
  }

  // 3. Festivo / descanso (se conservan las horas por si trabajo).
  if (input.isHoliday) {
    result.dayResult = 'holiday';
    result.reason = overall.entry ? 'holiday_worked' : 'holiday';
    applyHours(0);
    return result;
  }
  if (input.plan.segments.length === 0) {
    result.dayResult = input.plan.isRestDay ? 'rest_day' : 'no_schedule';
    result.reason = input.plan.isRestDay ? 'rest_day' : 'no_shift_for_day';
    applyHours(0);
    return result;
  }

  // 4. Sin ninguna checada: falta.
  if (!overall.entry) {
    result.dayResult = 'absent';
    result.reason = punches.length === 0 ? 'no_punches' : 'no_entry_in_window';
    result.segments = input.plan.segments.map((segment) => emptySegmentDetail(segment));
    return result;
  }

  // 5. Evaluacion por tramo.
  let totalLate = 0;
  let totalEarly = 0;
  let worked = 0;
  let hasWorked = false;
  let maxRawLate = 0;
  let missingSegments = 0;
  let missingExit = false;
  let exitAfterWindow = false;
  let totalBreak = 0;
  const details: SegmentDetail[] = [];

  input.plan.segments.forEach((segment, index) => {
    const pair = segmentPairs[index] ?? { entry: null, exit: null };
    if (!pair.entry) {
      missingSegments += 1;
      details.push(emptySegmentDetail(segment));
      return;
    }

    const expectedStart = midnight + segment.startMinute * MS_PER_MINUTE;
    const expectedEnd = midnight + segment.endMinute * MS_PER_MINUTE;

    let lateMinutes = 0;
    let rawLate = 0;
    if (!segment.flexible && pair.entry) {
      rawLate = Math.max(0, Math.round((pair.entry.at - expectedStart) / MS_PER_MINUTE));
      lateMinutes = rawLate > settings.tolerance_min ? rawLate : 0;
    }
    let earlyMinutes = 0;
    if (!segment.flexible && pair.exit) {
      const rawEarly = Math.max(0, Math.round((expectedEnd - pair.exit.at) / MS_PER_MINUTE));
      earlyMinutes = rawEarly > settings.early_exit_min ? rawEarly : 0;
    }
    let hours: number | null = null;
    let breakMinutes: number | null = null;
    let breaks: BreakInterval[] = [];
    if (pair.entry && pair.exit) {
      breakMinutes = segment.breakMinutes;
      if (segment.breakFromPunches) {
        const punched = pairBreaks(groups[index] ?? [], pair.entry.at, pair.exit.at);
        breaks = punched.breaks;
        if (punched.incomplete) result.hasPendingReview = true;
        else if (breaks.length > 0) breakMinutes = Math.round(breaks.reduce((sum, item) => sum + item.endAt - item.startAt, 0) / MS_PER_MINUTE);
      }
      hours = Math.max(0, (pair.exit.at - pair.entry.at) / MS_PER_HOUR - breakMinutes / 60);
      worked += hours;
      totalBreak += breakMinutes;
      hasWorked = true;
      // Quedarse despues de la ventana solo vale como salida si la regla reconoce ese tiempo extra.
      if (pair.exitAfterWindow && input.authorizedOvertimeHours <= 0 && overtimeRule !== 'automatic') {
        missingExit = true;
        exitAfterWindow = true;
      }
    } else if (pair.entry && !pair.exit) {
      missingExit = true;
    }

    totalLate += lateMinutes;
    totalEarly += earlyMinutes;
    maxRawLate = Math.max(maxRawLate, rawLate);
    details.push({
      shiftId: segment.shiftId,
      name: segment.name,
      expectedStart: formatMinute(segment.startMinute),
      expectedEnd: formatMinute(segment.endMinute),
      clockInRef: pair.entry?.ref ?? null,
      clockOutRef: pair.exit?.ref ?? null,
      clockInAt: pair.entry?.at ?? null,
      clockOutAt: pair.exit?.at ?? null,
      lateMinutes,
      earlyDepartureMinutes: earlyMinutes,
      hours: hours === null ? null : roundTo(hours, 2),
      breakMinutes,
      breaks,
      hasPunches: true,
    });
  });

  result.segments = details;
  result.lateMinutes = totalLate;
  result.earlyDepartureMinutes = totalEarly;
  if (hasWorked) {
    result.workedHours = roundTo(worked, 2);
    result.breakMinutes = totalBreak;
  }
  applyHours(plannedHours);

  // 6. Resultado final por prioridad.
  if (maxRawLate > settings.late_until_min) {
    result.dayResult = 'absent';
    result.reason = 'excessive_late';
  } else if (missingExit && settings.missing_exit_result === 'absent') {
    result.dayResult = 'absent';
    result.reason = exitAfterWindow ? 'exit_after_window' : 'missing_exit';
  } else if (result.workedHours !== null && result.workedHours < settings.min_workday_hours) {
    result.dayResult = 'absent';
    result.reason = 'workday_incomplete';
  } else if (missingSegments > 0) {
    result.dayResult = settings.missing_segment_result === 'absent' ? 'absent' : 'partial_absence';
    result.reason = 'missing_segment';
  } else if (totalLate > 0) {
    result.dayResult = 'late';
    result.reason = 'late_entry';
  } else if (totalEarly > 0) {
    result.dayResult = 'early_departure';
    result.reason = 'early_exit';
  } else {
    result.dayResult = 'present';
    result.reason = missingExit ? (exitAfterWindow ? 'exit_after_window' : 'missing_exit_tolerated') : 'on_time';
    if (missingExit) {
      result.hasPendingReview = true;
    }
  }

  return result;
};

const emptySegmentDetail = (segment: DaySegment): SegmentDetail => ({
  shiftId: segment.shiftId,
  name: segment.name,
  expectedStart: formatMinute(segment.startMinute),
  expectedEnd: formatMinute(segment.endMinute),
  clockInRef: null,
  clockOutRef: null,
  clockInAt: null,
  clockOutAt: null,
  lateMinutes: 0,
  earlyDepartureMinutes: 0,
  hours: null,
  breakMinutes: null,
  breaks: [],
  hasPunches: false,
});
