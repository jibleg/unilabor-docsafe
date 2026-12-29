import pool from '../../../config/db';
import type { Queryable } from '../../../utils/transaction';
import { notFound } from '../attendance-errors';
import { getAttendanceSettings } from '../attendance-settings.service';
import {
  evaluateDraft,
  markApplies,
  normalizePositionKey,
  semesterRange,
  type CalendarMark,
  type DailyLimit,
  type DraftEvaluation,
  type VacationRequestKind,
} from '../engine/vacation-rules';
import { roundTo } from '../engine/time';
import { getWorkingDaySet } from '../working-days.service';
import { listCalendarMarks, loadAdjacentBlocks, loadHolidayMap } from './calendar.service';
import { ensureSemesterFor, getEmployeeAllotment, type AllotmentStatus, type SemesterView } from './semesters.service';
import { pendingDaysSql } from './pending-days.sql';
import { loadYearSummaries } from './year-summary.service';
import { attendanceToday } from '../vacation-periods.service';

/**
 * Arma el contexto de una solicitud o cambio (horario, festivos, catalogo,
 * vacaciones existentes, cupos, ausencias del mismo puesto) y lo evalua con el
 * motor puro (engine/vacation-rules.ts).
 */

/**
 * Puesto principal del colaborador (catalogo rh_positions). La regla de
 * vacaciones por puesto se aplica sobre el y en todas las sucursales; las
 * asignaciones de rh_employee_positions son puestos autorizados (varios por
 * persona) y no cuentan. `e` es el alias de public.employees.
 */
export const PRIMARY_POSITION_JOIN = 'LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id';
/** Nombre del puesto para mostrar: el principal o, si no tiene, el texto del expediente. */
export const POSITION_LABEL_SQL = 'COALESCE(pp.name, e.position)';

export interface EmployeeVacationProfile {
  id: number;
  full_name: string;
  employee_code: string;
  hire_date: string | null;
  branch_id: number | null;
  branch_name: string | null;
  /** Nombre del puesto principal (o el texto del expediente si aun no lo tiene). */
  position: string | null;
  primary_position_id: number | null;
  /** Clave normalizada del puesto principal; null = sin puesto principal (no aplica la regla por puesto). */
  position_key: string | null;
  user_id: string | null;
  is_active: boolean;
}

export const loadEmployeeProfile = async (employeeId: number, db: Queryable = pool): Promise<EmployeeVacationProfile> => {
  const { rows } = await db.query<{
    id: string; full_name: string; employee_code: string; hire_date: string | null; branch_id: string | null;
    branch_name: string | null; position: string | null; primary_position_id: string | null; position_code: string | null;
    user_id: string | null; is_active: boolean;
  }>(
    `SELECT e.id::text, e.full_name, e.employee_code, e.hire_date::text AS hire_date, e.branch_id::text,
            u.name AS branch_name, ${POSITION_LABEL_SQL} AS position, e.primary_position_id::text, pp.code AS position_code,
            e.user_id::text, e.is_active
       FROM public.employees e LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id
       ${PRIMARY_POSITION_JOIN}
      WHERE e.id = $1`,
    [employeeId],
  );
  const row = rows[0];
  if (!row) return notFound('Colaborador no encontrado.');
  return {
    id: Number(row.id),
    full_name: row.full_name,
    employee_code: row.employee_code,
    hire_date: row.hire_date,
    branch_id: row.branch_id === null ? null : Number(row.branch_id),
    branch_name: row.branch_name,
    position: row.position,
    primary_position_id: row.primary_position_id === null ? null : Number(row.primary_position_id),
    position_key: normalizePositionKey(row.position_code),
    user_id: row.user_id,
    is_active: row.is_active,
  };
};

export const hasActivePrivilege = async (employeeId: number, today: string, db: Queryable = pool): Promise<boolean> => {
  const { rows } = await db.query(
    `SELECT 1 FROM attendance.vacation_privileges
      WHERE employee_id = $1 AND revoked_at IS NULL AND (valid_until IS NULL OR valid_until >= $2::date)`,
    [employeeId, today],
  );
  return rows.length > 0;
};

export interface EmployeeVacationDays {
  /** Vacaciones autorizadas que no son dias colectivos. */
  approved: Set<string>;
  /** Dias colectivos aplicados (vacaciones o descanso concedido). */
  collective: Set<string>;
}

/** Dias de vacaciones autorizadas del colaborador en el rango, separando los colectivos. */
export const loadEmployeeVacationDays = async (
  employeeId: number,
  from: string,
  to: string,
  db: Queryable = pool,
): Promise<EmployeeVacationDays> => {
  const { rows } = await db.query<{ day: string; collective: boolean }>(
    `SELECT d::date::text AS day, (r.kind = 'collective' OR t.code = 'company_rest') AS collective
       FROM attendance.incidents i
       JOIN attendance.incident_types t ON t.id = i.incident_type_id
       LEFT JOIN attendance.vacation_requests r ON r.id = i.vacation_request_id
       CROSS JOIN LATERAL generate_series(GREATEST(i.start_date, $2::date), LEAST(i.end_date, $3::date), interval '1 day') AS d
      WHERE i.employee_id = $1 AND i.incident_status = 'authorized'
        AND (t.deducts_vacation OR t.code = 'company_rest') AND NOT t.is_hourly
        AND i.end_date >= $2::date AND i.start_date <= $3::date`,
    [employeeId, from, to],
  );
  const approved = new Set<string>();
  const collective = new Set<string>();
  rows.forEach((row) => (row.collective ? collective : approved).add(row.day));
  return { approved, collective };
};

/** Dias de otras solicitudes del colaborador aun sin resolver (para no duplicar). */
const loadPendingDays = async (employeeId: number, excludeRequestId: number | null, db: Queryable): Promise<Set<string>> => {
  const { rows } = await db.query<{ day: string }>(
    `SELECT d.day_date::text AS day FROM attendance.vacation_request_days d
       JOIN attendance.vacation_requests r ON r.id = d.request_id
      WHERE r.employee_id = $1 AND r.status = 'submitted' AND d.operation = 'add' AND d.decision = 'pending'
        AND ($2::bigint IS NULL OR r.id <> $2)`,
    [employeeId, excludeRequestId],
  );
  return new Set(rows.map((row) => row.day));
};

/** Dias que RH no aprobo al colaborador en el semestre (no se vuelven a pedir). */
const loadRejectedDays = async (employeeId: number, semesterId: number, db: Queryable): Promise<Set<string>> => {
  const { rows } = await db.query<{ day: string }>(
    `SELECT d.day_date::text AS day FROM attendance.vacation_request_days d
       JOIN attendance.vacation_requests r ON r.id = d.request_id
      WHERE r.employee_id = $1 AND r.semester_id = $2 AND r.kind = 'request'
        AND d.operation = 'add' AND d.decision = 'rejected'`,
    [employeeId, semesterId],
  );
  return new Set(rows.map((row) => row.day));
};

/**
 * Dias de vacaciones entre $2 y $3 de los colaboradores que cumplen `who`
 * (condicion sobre $1): autorizados (no colectivos) y de solicitudes sin resolver.
 */
const absenceDaysSql = (who: string): string => `
       SELECT i.employee_id, d::date::text AS day, TRUE AS authorized
         FROM attendance.incidents i
         JOIN attendance.incident_types t ON t.id = i.incident_type_id
         LEFT JOIN attendance.vacation_requests r ON r.id = i.vacation_request_id
         CROSS JOIN LATERAL generate_series(GREATEST(i.start_date, $2::date), LEAST(i.end_date, $3::date), interval '1 day') AS d
        WHERE i.employee_id ${who} AND i.incident_status = 'authorized' AND t.deducts_vacation AND NOT t.is_hourly
          AND COALESCE(r.kind, '') <> 'collective' AND i.end_date >= $2::date AND i.start_date <= $3::date
       UNION
       SELECT r.employee_id, d.day_date::text, FALSE
         FROM attendance.vacation_request_days d JOIN attendance.vacation_requests r ON r.id = d.request_id
        WHERE r.employee_id ${who} AND r.status = 'submitted' AND d.operation = 'add' AND d.decision = 'pending'
          AND d.day_date BETWEEN $2::date AND $3::date`;

/** Limite de colaboradores por dia y cuantas OTRAS personas activas ya tienen cada fecha. */
export const loadDailyLimit = async (employeeId: number, from: string, to: string, db: Queryable = pool): Promise<DailyLimit> => {
  const { vacations_daily_limit: max, vacations_daily_limit_counts: counts, vacations_daily_limit_action: action } = await getAttendanceSettings();
  if (max === 0) return { max, counts, action, taken: new Map() };
  const { rows } = await db.query<{ day: string; authorized: number; total: number }>(
    `SELECT x.day, COUNT(DISTINCT x.employee_id) FILTER (WHERE x.authorized)::int AS authorized, COUNT(DISTINCT x.employee_id)::int AS total
       FROM (${absenceDaysSql('<> $1::bigint')}) x
       JOIN public.employees e ON e.id = x.employee_id AND e.is_active GROUP BY x.day`,
    [employeeId, from, to],
  );
  return { max, counts, action, taken: new Map(rows.map((row) => [row.day, { authorized: row.authorized, total: row.total }])) };
};

/**
 * Ausencias de otras personas con el mismo puesto principal, en todas las
 * sucursales, por fecha: vacaciones autorizadas (no colectivas) y dias de
 * solicitudes sin resolver.
 */
export const loadSameRoleAbsences = async (
  profile: EmployeeVacationProfile,
  from: string,
  to: string,
  db: Queryable = pool,
): Promise<{ byDate: Map<string, number>; people: Map<string, string[]> }> => {
  const byDate = new Map<string, number>();
  const people = new Map<string, string[]>();
  if (!profile.primary_position_id) return { byDate, people };
  const colleagues = await db.query<{ id: string }>(
    'SELECT id::text FROM public.employees WHERE is_active AND id <> $1 AND primary_position_id = $2',
    [profile.id, profile.primary_position_id],
  );
  const ids = colleagues.rows.map((row) => Number(row.id));
  if (ids.length === 0) return { byDate, people };
  const { rows } = await db.query<{ day: string; full_name: string }>(
    `SELECT DISTINCT x.day, e.full_name FROM (${absenceDaysSql('= ANY($1::bigint[])')}) x JOIN public.employees e ON e.id = x.employee_id`,
    [ids, from, to],
  );
  for (const row of rows) {
    byDate.set(row.day, (byDate.get(row.day) ?? 0) + 1);
    people.set(row.day, [...(people.get(row.day) ?? []), row.full_name]);
  }
  return { byDate, people };
};

export const loadPositionQuota = async (profile: EmployeeVacationProfile, db: Queryable = pool): Promise<number> => {
  const settings = await getAttendanceSettings();
  if (!profile.position_key) return settings.vacations_default_position_quota;
  // El cupo por puesto es global (todas las sucursales).
  const { rows } = await db.query<{ max_simultaneous: number }>(
    'SELECT max_simultaneous FROM attendance.vacation_position_quotas WHERE position_key = $1 AND branch_id IS NULL LIMIT 1',
    [profile.position_key],
  );
  return rows[0]?.max_simultaneous ?? settings.vacations_default_position_quota;
};

export interface DraftRequest {
  employeeId: number;
  kind: VacationRequestKind;
  addDays: string[];
  removeDays: string[];
  /** Solicitud que se esta resolviendo (no cuenta como pendiente de si misma). */
  excludeRequestId?: number | null;
  /** Lo pide el propio colaborador (no RH): no puede exceder su cupo. */
  bySelf?: boolean;
}

export interface DraftContextResult {
  evaluation: DraftEvaluation;
  semester: SemesterView;
  allotment: AllotmentStatus;
  profile: EmployeeVacationProfile;
  privileged: boolean;
  legal_available: number;
  same_role: Record<string, string[]>;
  position_quota: number;
}

/** Evalua una solicitud o un cambio del colaborador con todo su contexto. */
export const evaluateEmployeeDraft = async (draft: DraftRequest, db: Queryable = pool): Promise<DraftContextResult> => {
  const settings = await getAttendanceSettings();
  const today = await attendanceToday();
  const profile = await loadEmployeeProfile(draft.employeeId, db);
  const all = [...draft.addDays, ...draft.removeDays].sort();
  const anchor = draft.addDays.slice().sort()[0] ?? all[0] ?? today;
  const semester = await ensureSemesterFor(anchor, db);
  const range = semesterRange(semester.year, semester.half);
  const from = all[0] && all[0] < range.start ? all[0] : range.start;
  const to = all[all.length - 1] && all[all.length - 1]! > range.end ? all[all.length - 1]! : range.end;

  // Secuencial: dentro de una transaccion el mismo cliente no admite consultas simultaneas.
  const allotment = await getEmployeeAllotment(semester.id, profile.id, db);
  const privileged = await hasActivePrivilege(profile.id, today, db);
  const workingDays = await getWorkingDaySet(profile.id, from, to, db);
  const holidays = await loadHolidayMap(from, to, db);
  const adjacent = await loadAdjacentBlocks(from, to, db);
  const marks = await listCalendarMarks(from, to, db);
  const vacation = await loadEmployeeVacationDays(profile.id, from, to, db);
  const pending = await loadPendingDays(profile.id, draft.excludeRequestId ?? null, db);
  const rejected = await loadRejectedDays(profile.id, semester.id, db);
  const sameRole = await loadSameRoleAbsences(profile, from, to, db);
  const quota = await loadPositionQuota(profile, db);
  const dailyLimit = await loadDailyLimit(profile.id, from, to, db);

  const applicable = new Map<string, CalendarMark[]>();
  for (const mark of marks) {
    if (!markApplies(mark, profile.position_key, profile.branch_id)) continue;
    applicable.set(mark.date, [...(applicable.get(mark.date) ?? []), mark]);
  }

  // Saldo del año (cada año inicia en 0): cupos de sus dos semestres menos lo usado y lo que esta en analisis.
  const yearSummary = (await loadYearSummaries(semester.year, profile.id, db)).get(profile.id);
  const legalAvailable = yearSummary?.available_days ?? 0;
  const pendingSelf = draft.excludeRequestId
    ? await db.query<{ requested_days: number }>(
        `SELECT ${pendingDaysSql('r')}::float8 AS requested_days FROM attendance.vacation_requests r WHERE r.id = $1 AND r.status = $2`,
        [draft.excludeRequestId, 'submitted'],
      )
    : null;
  const selfPending = pendingSelf?.rows[0]?.requested_days ?? 0;

  const evaluation = evaluateDraft({
    kind: draft.kind,
    today,
    privileged,
    windowOpen: semester.window_open_today,
    eligible: allotment.eligible,
    semester: range,
    addDays: draft.addDays,
    removeDays: draft.removeDays,
    workingDays,
    holidays: new Set(holidays.keys()),
    marks: applicable,
    adjacent,
    approvedDays: vacation.approved,
    collectiveDays: vacation.collective,
    pendingDays: pending,
    rejectedDays: rejected,
    quotaAvailable: roundTo(allotment.available_days + selfPending, 1),
    legalAvailable: roundTo(legalAvailable + selfPending, 1),
    sameRoleAbsences: sameRole.byDate,
    positionQuota: quota,
    dailyLimit,
    underReview: draft.excludeRequestId != null,
    bySelf: draft.bySelf ?? false,
    settings: {
      maxConsecutiveDays: settings.vacations_max_consecutive_days,
      privilegedNoticeDays: settings.vacations_privileged_notice_days,
    },
  });
  if (!profile.primary_position_id && draft.addDays.length > 0) {
    evaluation.warnings.push('El colaborador no tiene puesto principal: no se revisa que coincida con otra persona del mismo puesto. RH debe asignarlo.');
  }
  const sameRoleDays: Record<string, string[]> = {};
  for (const date of draft.addDays) {
    const names = sameRole.people.get(date);
    if (names?.length) sameRoleDays[date] = names;
  }
  return {
    evaluation,
    semester,
    allotment,
    profile,
    privileged,
    legal_available: legalAvailable,
    same_role: sameRoleDays,
    position_quota: quota,
  };
};
