import { addDays, daysBetween, isoWeekday, type DateString } from './time';

/**
 * Reglas PURAS de la gestion de vacaciones de UNILABOR (REH-INS-001 art. 14,
 * REH-INS-002 y las decisiones de RH del 29-nov-2026). Sin acceso a BD.
 *
 *   * Dos semestres (ene-jun y jul-dic). Cada uno recibe un porcentaje del
 *     derecho anual vigente al inicio del semestre: piso en el 1.o y techo en el
 *     2.o (15 dias al 50 % = 7 + 8).
 *   * Dias bloqueados: festivo +/- N dias habiles, catalogo del REH-REG-014
 *     (bloqueados, por puesto, evaluaciones externas). Para un colaborador con
 *     privilegio, y para las acciones de RH, el bloqueo es solo advertencia.
 *   * Fuera de la ventana (solicitud extemporanea) solo pide un colaborador con
 *     privilegio, con 1 dia de anticipacion; dentro de la ventana no aplica.
 *   * Limite de colaboradores por dia (configurable): el dia lleno con vacaciones
 *     autorizadas se bloquea o solo avisa (para RH y con privilegio, siempre
 *     aviso); si se llena contando solicitudes por resolver, solo avisa.
 *   * No solo sabado, tope de dias continuos, cupo del semestre y cupo por puesto.
 *   * El colaborador no puede pedir mas dias que su cupo disponible, ni con
 *     privilegio; el adelanto solo lo registra o lo autoriza RH.
 */

export type VacationRequestKind =
  | 'request'
  | 'privileged_change'
  | 'force_majeure'
  | 'authority_move'
  | 'direct_assignment';

/** dg_blocked: bloqueo por instruccion del Director General (sin privilegio no se piden; con privilegio, RH o el DG deciden). */
export type CalendarMarkKind = 'collective' | 'blocked' | 'position_blocked' | 'evaluation' | 'dg_blocked';

export interface CalendarMark {
  date: DateString;
  kind: CalendarMarkKind;
  label: string;
  positionKeys: string[] | null;
  branchIds: number[] | null;
}

export interface SemesterRange {
  year: number;
  half: 1 | 2;
  start: DateString;
  end: DateString;
}

export const semesterRange = (year: number, half: 1 | 2): SemesterRange => ({
  year,
  half,
  start: half === 1 ? `${year}-01-01` : `${year}-07-01`,
  end: half === 1 ? `${year}-06-30` : `${year}-12-31`,
});

export const semesterOf = (date: DateString): { year: number; half: 1 | 2 } => {
  const [year, month] = date.split('-').map(Number) as [number, number];
  return { year, half: month <= 6 ? 1 : 2 };
};

/** Cupo del semestre: piso en el primero y techo en el segundo (15 al 50 % = 7 y 8). */
export const semesterQuota = (annualEntitlement: number, sharePercent: number, half: 1 | 2): number => {
  if (annualEntitlement <= 0 || sharePercent <= 0) return 0;
  const raw = (annualEntitlement * sharePercent) / 100;
  const rounded = Math.round(raw * 1000) / 1000;
  return half === 1 ? Math.floor(rounded) : Math.ceil(rounded);
};

/** Puesto del expediente normalizado (mayusculas, sin acentos ni espacios dobles); null si esta vacio. */
export const normalizePositionKey = (value: string | null | undefined): string | null => {
  const key = (value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
  return key || null;
};

/** Dia habil para el calendario de UNILABOR: lunes a sabado que no es festivo. */
const isBusinessDay = (date: DateString, holidays: ReadonlySet<DateString>): boolean =>
  isoWeekday(date) !== 7 && !holidays.has(date);

/**
 * Dias bloqueados junto a cada festivo: `count` dias habiles antes y despues.
 * Devuelve fecha -> nombre del festivo.
 */
export const holidayAdjacentDays = (
  holidays: ReadonlyMap<DateString, string>,
  count: number,
): Map<DateString, string> => {
  const result = new Map<DateString, string>();
  if (count <= 0) return result;
  const holidaySet = new Set(holidays.keys());
  for (const [holiday, name] of holidays) {
    for (const direction of [-1, 1]) {
      let cursor = holiday;
      let found = 0;
      for (let guard = 0; guard < 14 && found < count; guard += 1) {
        cursor = addDays(cursor, direction);
        if (isBusinessDay(cursor, holidaySet)) {
          found += 1;
          if (!result.has(cursor)) result.set(cursor, name);
        }
      }
    }
  }
  return result;
};

/** La marca del catalogo aplica al colaborador (por puesto y sucursal). */
export const markApplies = (mark: CalendarMark, positionKey: string | null, branchId: number | null): boolean => {
  if (mark.branchIds && mark.branchIds.length > 0 && (branchId === null || !mark.branchIds.includes(branchId))) return false;
  if (mark.kind === 'position_blocked') {
    if (!mark.positionKeys || mark.positionKeys.length === 0) return true;
    return positionKey !== null && mark.positionKeys.includes(positionKey);
  }
  return true;
};

export interface DraftSettings {
  maxConsecutiveDays: number;
  privilegedNoticeDays: number;
}

/** Limite de colaboradores de vacaciones por dia, entre todas las sucursales. */
export interface DailyLimit {
  /** 0 = sin limite. */
  max: number;
  /** with_pending: las solicitudes por resolver tambien ocupan lugar; authorized_only: solo lo autorizado. */
  counts: 'with_pending' | 'authorized_only';
  action: 'block' | 'warn';
  /** Otras personas con ese dia: autorizado, y en total (autorizado o por resolver). */
  taken: ReadonlyMap<DateString, { authorized: number; total: number }>;
}

/** full: el limite se alcanzo con lo que cuenta segun la regla; requested: solo contando ademas las solicitudes por resolver. */
export const dailyLimitLevel = (limit: DailyLimit, date: DateString): 'full' | 'requested' | null => {
  const taken = limit.taken.get(date);
  if (limit.max === 0 || !taken) return null;
  if ((limit.counts === 'with_pending' ? taken.total : taken.authorized) >= limit.max) return 'full';
  return taken.total >= limit.max ? 'requested' : null;
};

export interface DraftInput {
  kind: VacationRequestKind;
  today: DateString;
  privileged: boolean;
  /** Hay ventana de solicitud abierta para el semestre de las fechas. */
  windowOpen: boolean;
  /** El colaborador ya cumplio un anio de servicio al inicio del semestre. */
  eligible: boolean;
  semester: SemesterRange;
  addDays: readonly DateString[];
  removeDays: readonly DateString[];
  /** Dias en que el colaborador tiene turno segun su programacion. */
  workingDays: ReadonlySet<DateString>;
  holidays: ReadonlySet<DateString>;
  /** Marcas del catalogo que aplican a este colaborador, por fecha. */
  marks: ReadonlyMap<DateString, CalendarMark[]>;
  /** Bloqueo junto a festivo: fecha -> festivo. */
  adjacent: ReadonlyMap<DateString, string>;
  /** Vacaciones ya autorizadas (no colectivas) del colaborador. */
  approvedDays: ReadonlySet<DateString>;
  /** Dias colectivos ya aplicados al colaborador. */
  collectiveDays: ReadonlySet<DateString>;
  /** Dias en otras solicitudes suyas aun sin resolver. */
  pendingDays: ReadonlySet<DateString>;
  /** Dias que RH no aprobo en este semestre (no se vuelven a pedir con una solicitud). */
  rejectedDays: ReadonlySet<DateString>;
  /** Cupo disponible del semestre (cupo + arrastre + ajuste - usado - pendiente). */
  quotaAvailable: number;
  /** Saldo legal disponible (periodos por aniversario). */
  legalAvailable: number;
  /** Otras personas del mismo puesto y sucursal ausentes ese dia (autorizadas o por resolver). */
  sameRoleAbsences: ReadonlyMap<DateString, number>;
  positionQuota: number;
  dailyLimit: DailyLimit;
  /** RH revisa una solicitud ya enviada: el limite por dia solo se avisa. */
  underReview: boolean;
  /** Lo pide el propio colaborador: exceder el cupo del semestre es error (para RH es aviso). */
  bySelf: boolean;
  settings: DraftSettings;
}

export interface DraftDay {
  date: DateString;
  operation: 'add' | 'remove';
  working: boolean;
  notes: string[];
}

export interface DraftEvaluation {
  errors: string[];
  warnings: string[];
  days: DraftDay[];
  add_working_days: number;
  remove_working_days: number;
  /** Dias netos que consume (agregar - quitar). */
  net_days: number;
  extemporaneous: boolean;
}

const RH_KINDS: ReadonlySet<VacationRequestKind> = new Set(['authority_move', 'direct_assignment']);

const formatShort = (date: DateString): string => {
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
};

const listDates = (dates: readonly DateString[], max = 4): string => {
  const shown = dates.slice(0, max).map(formatShort).join(', ');
  return dates.length > max ? `${shown} y ${dates.length - max} mas` : shown;
};

/**
 * Bloques de vacaciones continuas: dias de vacaciones (los de la solicitud y los
 * ya autorizados) separados solo por dias no laborables. Devuelve los dias
 * laborables de cada bloque.
 */
export const vacationBlocks = (
  vacationDays: ReadonlySet<DateString>,
  workingDays: ReadonlySet<DateString>,
): DateString[][] => {
  const sorted = [...vacationDays].filter((date) => workingDays.has(date)).sort();
  const blocks: DateString[][] = [];
  let current: DateString[] = [];
  for (const date of sorted) {
    const previous = current[current.length - 1];
    if (previous) {
      let broken = false;
      for (let cursor = addDays(previous, 1); cursor < date; cursor = addDays(cursor, 1)) {
        if (workingDays.has(cursor) && !vacationDays.has(cursor)) {
          broken = true;
          break;
        }
      }
      if (broken) {
        blocks.push(current);
        current = [];
      }
    }
    current.push(date);
  }
  if (current.length) blocks.push(current);
  return blocks;
};

const noticeIssue = (input: DraftInput, firstDay: DateString | null): { error: string | null; extemporaneous: boolean } => {
  if (!firstDay || RH_KINDS.has(input.kind) || input.kind === 'force_majeure') return { error: null, extemporaneous: false };
  const days = daysBetween(input.today, firstDay);
  if (input.kind === 'request' && input.windowOpen) return { error: null, extemporaneous: false };
  const extemporaneous = input.kind === 'request';
  if (extemporaneous && !input.privileged) {
    return {
      error: 'La ventana de solicitud no esta abierta: fuera de ella solo un colaborador con privilegio puede solicitar vacaciones (solicitud extemporanea).',
      extemporaneous,
    };
  }
  const required = input.settings.privilegedNoticeDays;
  if (days < required) return { error: `Se requiere al menos ${required} dia(s) de anticipacion.`, extemporaneous };
  return { error: null, extemporaneous };
};

/** Evalua una solicitud o un cambio antes de enviarlo: errores impiden enviarlo; avisos los decide RH. */
export const evaluateDraft = (input: DraftInput): DraftEvaluation => {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rhKind = RH_KINDS.has(input.kind);
  const blocksAreWarnings = rhKind || input.privileged;
  const addDates = [...new Set(input.addDays)].sort();
  const removeDates = [...new Set(input.removeDays)].sort();
  const days: DraftDay[] = [];

  if (input.kind === 'request' || input.kind === 'direct_assignment') {
    if (removeDates.length) errors.push('Una solicitud solo agrega dias; para quitar o mover usa un cambio.');
  } else if (removeDates.length === 0) {
    errors.push('Indica los dias aprobados que se quitan o se mueven.');
  }
  if (input.kind === 'privileged_change' && !input.privileged) {
    errors.push('Solo un colaborador con privilegio puede agregar, quitar o mover dias aprobados; sin privilegio, solo por fuerza mayor.');
  }
  if (input.kind === 'force_majeure' && addDates.length > 0 && removeDates.length === 0) {
    errors.push('Por fuerza mayor solo se pueden quitar o mover dias ya aprobados, no agregar nuevos.');
  }
  if (input.kind === 'request' && !input.eligible) {
    errors.push('Aun no cumples un anio de servicio al inicio de este semestre: las vacaciones se solicitan a partir del primer aniversario.');
  }
  if (addDates.length === 0 && removeDates.length === 0) errors.push('Elige al menos un dia.');

  const pastAdds: DateString[] = [];
  const outside: DateString[] = [];
  const blocked: string[] = [];
  const dgBlocked: string[] = [];
  const rejectedAgain: DateString[] = [];
  const overlaps: DateString[] = [];
  const collective: DateString[] = [];
  for (const date of addDates) {
    const notes: string[] = [];
    const working = input.workingDays.has(date) && !input.holidays.has(date);
    if (date <= input.today) pastAdds.push(date);
    if (date < input.semester.start || date > input.semester.end) outside.push(date);
    if (input.holidays.has(date)) notes.push('Festivo: no descuenta.');
    else if (!input.workingDays.has(date)) notes.push('Descanso: no descuenta.');
    if (input.collectiveDays.has(date)) collective.push(date);
    if (input.approvedDays.has(date) && !removeDates.includes(date)) overlaps.push(date);
    if (input.pendingDays.has(date)) overlaps.push(date);
    if (input.kind === 'request' && input.rejectedDays.has(date)) rejectedAgain.push(date);
    const marks = input.marks.get(date) ?? [];
    for (const mark of marks) {
      if (mark.kind === 'collective') continue;
      notes.push(mark.label);
      (mark.kind === 'dg_blocked' ? dgBlocked : blocked).push(`${formatShort(date)} (${mark.label})`);
    }
    const holiday = input.adjacent.get(date);
    if (holiday) {
      notes.push(`Junto a festivo: ${holiday}`);
      blocked.push(`${formatShort(date)} (junto a ${holiday})`);
    }
    days.push({ date, operation: 'add', working, notes });
  }

  const pastRemoves: DateString[] = [];
  const notApproved: DateString[] = [];
  for (const date of removeDates) {
    const notes: string[] = [];
    if (date <= input.today) pastRemoves.push(date);
    if (!input.approvedDays.has(date)) notApproved.push(date);
    days.push({ date, operation: 'remove', working: input.workingDays.has(date) && !input.holidays.has(date), notes });
  }

  if (pastAdds.length) errors.push(`No se pueden pedir dias pasados ni el dia de hoy: ${listDates(pastAdds)}.`);
  if (outside.length) {
    errors.push(`Las fechas deben estar dentro del semestre (${formatShort(input.semester.start)} al ${formatShort(input.semester.end)}): ${listDates(outside)}.`);
  }
  // Ni con privilegio ni por RH: el festivo ya es descanso y no parte el periodo.
  const holidayAdds = addDates.filter((date) => input.holidays.has(date));
  if (holidayAdds.length) errors.push(`Son descanso obligatorio por ley y no se piden como vacaciones: ${listDates(holidayAdds)}.`);
  if (collective.length) errors.push(`Ya son dias colectivos de vacaciones: ${listDates(collective)}.`);
  if (overlaps.length) errors.push(`Ya tienes vacaciones aprobadas o solicitadas en: ${listDates([...new Set(overlaps)].sort())}.`);
  if (rejectedAgain.length) {
    errors.push(`RH no aprobo estos dias en este semestre y no pueden volver a solicitarse: ${listDates(rejectedAgain)}.`);
  }
  if (pastRemoves.length) errors.push(`Los dias ya disfrutados (o de hoy) no se quitan ni se mueven: ${listDates(pastRemoves)}.`);
  if (notApproved.length) errors.push(`Estos dias no son vacaciones aprobadas que se puedan quitar: ${listDates(notApproved)}.`);
  if (dgBlocked.length) {
    const list = `${dgBlocked.slice(0, 4).join(', ')}${dgBlocked.length > 4 ? ` y ${dgBlocked.length - 4} mas` : ''}`;
    // Igual que los bloqueos de RH: el colaborador con privilegio puede pedirlos (aviso) y RH decide.
    if (rhKind) warnings.push(`Dias bloqueados por Direccion General: ${list}. Se registran por autorizacion directa de RH o del Director General.`);
    else if (input.privileged) warnings.push(`Dias bloqueados por Direccion General: ${list}. Requiere autorizacion expresa de RH o del Director General.`);
    else errors.push(`Dias bloqueados por Direccion General: ${list}. Solo un colaborador con privilegio puede pedirlos; RH o el Director General deciden.`);
  }
  if (blocked.length) {
    const message = `Dias bloqueados en el calendario: ${blocked.slice(0, 4).join(', ')}${blocked.length > 4 ? ` y ${blocked.length - 4} mas` : ''}.`;
    if (blocksAreWarnings) warnings.push(`${message} Requiere autorizacion expresa de RH.`);
    else errors.push(`${message} Solo un colaborador con privilegio puede pedirlos, en casos extraordinarios.`);
  }

  const addWorking = days.filter((day) => day.operation === 'add' && day.working).map((day) => day.date);
  const removeWorking = days.filter((day) => day.operation === 'remove' && day.working).length;
  if (addDates.length > 0 && addWorking.length === 0) errors.push('Las fechas elegidas no tienen dias laborables segun tu horario.');
  if (input.kind === 'force_majeure' && addWorking.length > removeWorking) {
    errors.push('Por fuerza mayor no se pueden agregar mas dias de los que se quitan.');
  }

  // No solo sabado: cada bloque nuevo debe incluir otro dia laborable (viernes o lunes).
  const vacationSet = new Set<DateString>([...input.approvedDays, ...input.collectiveDays, ...addWorking]);
  removeDates.forEach((date) => vacationSet.delete(date));
  const blocks = vacationBlocks(vacationSet, new Set([...input.workingDays].filter((date) => !input.holidays.has(date))));
  const touched = blocks.filter((block) => block.some((date) => addWorking.includes(date)));
  const onlySaturday = touched.filter((block) => block.every((date) => isoWeekday(date) === 6));
  if (onlySaturday.length) {
    const message = 'No se permite solicitar solo el sabado: incluye el viernes o el lunes.';
    if (rhKind) warnings.push(message);
    else errors.push(message);
  }
  const longest = touched.reduce((max, block) => Math.max(max, block.length), 0);
  if (longest > input.settings.maxConsecutiveDays) {
    warnings.push(
      `Excede los dias de vacaciones permitidos de manera consecutiva (${input.settings.maxConsecutiveDays} dias): este periodo suma ${longest}. RH decide la excepcion.`,
    );
  }

  const net = addWorking.length - removeWorking;
  if (net > 0 && net > input.quotaAvailable) {
    const free = Math.max(0, input.quotaAvailable);
    if (input.bySelf) {
      errors.push(
        free === 0
          ? 'Ya no tienes dias disponibles en este periodo.'
          : `Solo tienes ${free} ${free === 1 ? 'dia disponible' : 'dias disponibles'} en este periodo y elegiste ${net}: quita ${net - free}.`,
      );
    } else {
      warnings.push(`Excede el cupo disponible del semestre (${free} dias) por ${net - free}: solo RH puede autorizarlo como adelanto.`);
    }
  }
  if (net > 0 && net > input.legalAvailable) {
    warnings.push(`Excede el saldo de vacaciones del año (${Math.max(0, input.legalAvailable)} dias).`);
  }
  const crowded = addWorking.filter((date) => (input.sameRoleAbsences.get(date) ?? 0) >= input.positionQuota);
  if (crowded.length) {
    warnings.push(
      `En ${listDates(crowded)} ya hay ${input.positionQuota === 1 ? 'otra persona' : `${input.positionQuota} personas`} con el mismo puesto principal de vacaciones (en cualquier sucursal): RH decide.`,
    );
  }

  const limitText = `${input.dailyLimit.max} ${input.dailyLimit.max === 1 ? 'colaborador' : 'colaboradores'} por dia`;
  const full = addWorking.filter((date) => dailyLimitLevel(input.dailyLimit, date) === 'full');
  if (full.length) {
    const message = `Limite de vacaciones alcanzado (${limitText}) en: ${listDates(full)}.`;
    if (input.dailyLimit.action === 'warn' || blocksAreWarnings || input.underReview) warnings.push(`${message} RH decide.`);
    else errors.push(`${message} Elige otra fecha.`);
  }
  const requested = addWorking.filter((date) => dailyLimitLevel(input.dailyLimit, date) === 'requested');
  if (requested.length) {
    warnings.push(`Con las solicitudes por resolver se llega al limite de vacaciones (${limitText}) en: ${listDates(requested)}. RH decide.`);
  }

  const notice = noticeIssue(input, [...addDates, ...removeDates].sort()[0] ?? null);
  if (notice.error) errors.push(notice.error);

  return {
    errors,
    warnings,
    days,
    add_working_days: addWorking.length,
    remove_working_days: removeWorking,
    net_days: net,
    extemporaneous: notice.extemporaneous,
  };
};

export interface RankCandidate {
  requestId: number;
  employeeId: number;
  hireDate: string | null;
  submittedAt: string;
  /** 1 = 1.a subventana (antiguedad), 2 = 2.a subventana (fecha de solicitud), 3 = fuera de la ventana. */
  tier: 1 | 2 | 3;
}

export interface RankedCandidate extends RankCandidate {
  rank: number;
  /** Misma antiguedad (fecha de ingreso) que otro: el empate lo decide RH. */
  tie: boolean;
}

/**
 * Orden de preferencia entre solicitudes del mismo puesto que se cruzan: primero
 * las de la 1.a subventana por antiguedad (ingreso mas antiguo; el empate lo
 * decide RH), luego las de la 2.a subventana por fecha de solicitud y al final
 * las extemporaneas, tambien por fecha de solicitud.
 */
export const rankBySeniority = (candidates: readonly RankCandidate[]): RankedCandidate[] => {
  const byArrival = (a: RankCandidate, b: RankCandidate): number =>
    a.submittedAt < b.submittedAt ? -1 : a.submittedAt > b.submittedAt ? 1 : a.requestId - b.requestId;
  const sorted = [...candidates].sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.tier === 1) {
      const ha = a.hireDate ?? '9999-12-31';
      const hb = b.hireDate ?? '9999-12-31';
      if (ha !== hb) return ha < hb ? -1 : 1;
    }
    return byArrival(a, b);
  });
  return sorted.map((candidate, index) => ({
    ...candidate,
    rank: index + 1,
    tie:
      candidate.tier === 1 &&
      sorted.some((other) => other.requestId !== candidate.requestId && other.tier === 1 && other.hireDate !== null && other.hireDate === candidate.hireDate),
  }));
};

/** Rangos continuos (por calendario) de una lista de fechas: [inicio, fin]. */
export const contiguousRanges = (dates: readonly DateString[]): Array<[DateString, DateString]> => {
  const sorted = [...new Set(dates)].sort();
  const ranges: Array<[DateString, DateString]> = [];
  for (const date of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && addDays(last[1], 1) === date) last[1] = date;
    else ranges.push([date, date]);
  }
  return ranges;
};

/**
 * Semestres que ve el colaborador en «Mis vacaciones»: los que no han terminado
 * del primer año vigente, mas los de años posteriores solo cuando RH ya publico
 * o abrio su ventana (asi no aparecen semestres creados por adelantado, p. ej.
 * Ene–Jun del año siguiente mientras sigue el año en curso).
 */
export const selfVisibleSemesters = <T extends { year: number; start_date: string; end_date: string; window_status: string }>(
  semesters: readonly T[],
  today: string,
): T[] => {
  const live = semesters.filter((semester) => semester.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const firstYear = live[0]?.year;
  return live.filter((semester) => semester.year === firstYear || semester.window_status !== 'draft');
};
