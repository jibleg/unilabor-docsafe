import pool from '../../../config/db';
import { addDays } from '../engine/time';
import { normalizePositionKey } from '../engine/vacation-rules';
import { getAttendanceSettings } from '../attendance-settings.service';
import { attendanceToday, vacationExpiryCutoff } from '../vacation-periods.service';
import { buildCalendarGrid, type MonthGridDay } from './calendar.service';
import { getSemester, listWithoutRequest, loadAllotmentStatus } from './semesters.service';

/** Tablero integral de vacaciones: panorama general, lista por colaborador y calendario. */

export interface PersonOnLeave {
  employee_id: number;
  full_name: string;
  branch_name: string | null;
  position: string | null;
  start_date: string;
  end_date: string;
  type: 'vacation' | 'company_rest';
}

export interface DashboardSummary {
  today: string;
  semester_id: number;
  on_leave_today: PersonOnLeave[];
  on_leave_next7: number;
  pending_requests: number;
  oldest_pending_days: number;
  pending_by_kind: Record<string, number>;
  totals: { eligible: number; quota: number; used: number; pending: number; available: number };
  without_request: number;
  art81_overdue: Array<{ employee_id: number; full_name: string; anniversary: string; pending_days: number }>;
  accumulated: Array<{ employee_id: number; full_name: string; balance: number }>;
  readiness: {
    active_employees: number;
    without_hire_date: number;
    without_schedule: number;
    holidays_in_semester: number;
    collective_days: number;
    collective_applied: boolean;
    window_status: string;
    calendar_signed: boolean;
  };
}

const branchFilter = (branchId: number | null, alias = 'e'): string => (branchId ? ` AND ${alias}.branch_id = ${Number(branchId)}` : '');

const loadOnLeave = async (from: string, to: string, branchId: number | null): Promise<PersonOnLeave[]> => {
  const { rows } = await pool.query<{
    employee_id: string; full_name: string; branch_name: string | null; position: string | null; start_date: string; end_date: string; code: string;
  }>(
    `SELECT i.employee_id::text, e.full_name, u.name AS branch_name, e.position, i.start_date::text, i.end_date::text, t.code
       FROM attendance.incidents i
       JOIN attendance.incident_types t ON t.id = i.incident_type_id
       JOIN public.employees e ON e.id = i.employee_id AND e.is_active
       LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id
      WHERE i.incident_status = 'authorized' AND (t.deducts_vacation OR t.code = 'company_rest') AND NOT t.is_hourly
        AND i.start_date <= $2::date AND i.end_date >= $1::date ${branchFilter(branchId)}
      ORDER BY i.start_date, e.full_name`,
    [from, to],
  );
  return rows.map((row) => ({
    employee_id: Number(row.employee_id),
    full_name: row.full_name,
    branch_name: row.branch_name,
    position: row.position,
    start_date: row.start_date,
    end_date: row.end_date,
    type: row.code === 'company_rest' ? 'company_rest' : 'vacation',
  }));
};

export const getDashboardSummary = async (semesterId: number, branchId: number | null): Promise<DashboardSummary> => {
  const today = await attendanceToday();
  const semester = await getSemester(semesterId);
  const [onToday, next7, pending, statuses, without, art81, accumulated, readiness] = await Promise.all([
    loadOnLeave(today, today, branchId),
    loadOnLeave(addDays(today, 1), addDays(today, 7), branchId),
    pool.query<{ kind: string; count: string; oldest: number | null }>(
      `SELECT r.kind, COUNT(*)::text AS count, MAX(CURRENT_DATE - r.submitted_at::date)::int AS oldest
         FROM attendance.vacation_requests r JOIN public.employees e ON e.id = r.employee_id
        WHERE r.status = 'submitted' ${branchFilter(branchId)} GROUP BY r.kind`,
    ),
    loadAllotmentStatus(semesterId),
    listWithoutRequest(semesterId),
    loadArt81Overdue(today, branchId),
    loadAccumulated(branchId),
    loadReadiness(semester.start_date, semester.end_date, semesterId),
  ]);
  const branchEmployees = branchId
    ? new Set((await pool.query<{ id: string }>('SELECT id::text FROM public.employees WHERE branch_id = $1', [branchId])).rows.map((row) => Number(row.id)))
    : null;
  const inScope = (employeeId: number) => !branchEmployees || branchEmployees.has(employeeId);
  const eligible = [...statuses.values()].filter((status) => status.eligible && inScope(status.employee_id));
  const sum = (pick: (s: (typeof eligible)[number]) => number) => Math.round(eligible.reduce((acc, s) => acc + pick(s), 0) * 10) / 10;
  const pendingByKind: Record<string, number> = {};
  let pendingTotal = 0;
  let oldest = 0;
  for (const row of pending.rows) {
    pendingByKind[row.kind] = Number(row.count);
    pendingTotal += Number(row.count);
    oldest = Math.max(oldest, row.oldest ?? 0);
  }
  return {
    today,
    semester_id: semesterId,
    on_leave_today: onToday,
    on_leave_next7: new Set(next7.map((person) => person.employee_id)).size,
    pending_requests: pendingTotal,
    oldest_pending_days: oldest,
    pending_by_kind: pendingByKind,
    totals: {
      eligible: eligible.length,
      quota: sum((s) => s.quota_days + s.carried_in_days + s.adjustment_days),
      used: sum((s) => s.used_days),
      pending: sum((s) => s.pending_days),
      available: sum((s) => s.available_days),
    },
    without_request: without.filter(inScope).length,
    art81_overdue: art81,
    accumulated,
    readiness,
  };
};

/** Periodos cuyo aniversario paso hace mas de 6 meses y aun tienen dias sin disfrutar (art. 81 LFT). */
const loadArt81Overdue = async (today: string, branchId: number | null) => {
  const { rows } = await pool.query<{ employee_id: string; full_name: string; anniversary: string; pending_days: number }>(
    `SELECT vp.employee_id::text, e.full_name, vp.period_start_date::text AS anniversary,
            (vp.days_entitled + vp.days_adjustment - vp.days_taken)::float8 AS pending_days
       FROM attendance.vacation_periods vp JOIN public.employees e ON e.id = vp.employee_id AND e.is_active
      WHERE vp.period_start_date + INTERVAL '6 months' < $1::date
        AND vp.days_entitled + vp.days_adjustment - vp.days_taken > 0 ${branchFilter(branchId)}
      ORDER BY vp.period_start_date LIMIT 50`,
    [today],
  );
  return rows.map((row) => ({ employee_id: Number(row.employee_id), full_name: row.full_name, anniversary: row.anniversary, pending_days: row.pending_days }));
};

/** Saldos legales mas altos (dias acumulados que no se pierden). */
const loadAccumulated = async (branchId: number | null) => {
  const cutoff = await vacationExpiryCutoff();
  const { rows } = await pool.query<{ employee_id: string; full_name: string; balance: number }>(
    `SELECT vp.employee_id::text, e.full_name,
            SUM(vp.days_entitled + vp.days_adjustment - vp.days_taken)::float8 AS balance
       FROM attendance.vacation_periods vp JOIN public.employees e ON e.id = vp.employee_id AND e.is_active
      WHERE vp.period_due_date >= $1::date ${branchFilter(branchId)}
      GROUP BY vp.employee_id, e.full_name
     HAVING SUM(vp.days_entitled + vp.days_adjustment - vp.days_taken) > 0
      ORDER BY balance DESC LIMIT 10`,
    [cutoff],
  );
  return rows.map((row) => ({ employee_id: Number(row.employee_id), full_name: row.full_name, balance: row.balance }));
};

const loadReadiness = async (from: string, to: string, semesterId: number) => {
  const { rows } = await pool.query<{
    active: string; without_hire: string; without_schedule: string; holidays: string; collective: string; applied: boolean;
    window_status: string; signed: boolean;
  }>(
    `SELECT (SELECT COUNT(*) FROM public.employees WHERE is_active)::text AS active,
            (SELECT COUNT(*) FROM public.employees WHERE is_active AND hire_date IS NULL)::text AS without_hire,
            (SELECT COUNT(*) FROM public.employees e WHERE e.is_active AND NOT EXISTS (
               SELECT 1 FROM attendance.shift_assignments a WHERE a.employee_id = e.id
                  AND a.start_date <= $2::date AND (a.end_date IS NULL OR a.end_date >= $1::date)))::text AS without_schedule,
            (SELECT COUNT(*) FROM attendance.holidays WHERE is_active AND holiday_date BETWEEN $1::date AND $2::date)::text AS holidays,
            (SELECT COUNT(*) FROM attendance.vacation_calendar_days WHERE is_active AND kind = 'collective'
                AND day_date BETWEEN $1::date AND $2::date)::text AS collective,
            (SELECT collective_applied_at IS NOT NULL FROM attendance.vacation_semesters WHERE id = $3) AS applied,
            (SELECT window_status FROM attendance.vacation_semesters WHERE id = $3) AS window_status,
            EXISTS (SELECT 1 FROM attendance.vacation_documents WHERE semester_id = $3 AND doc_type = 'calendar' AND status = 'signed') AS signed`,
    [from, to, semesterId],
  );
  const row = rows[0]!;
  return {
    active_employees: Number(row.active),
    without_hire_date: Number(row.without_hire),
    without_schedule: Number(row.without_schedule),
    holidays_in_semester: Number(row.holidays),
    collective_days: Number(row.collective),
    collective_applied: row.applied,
    window_status: row.window_status,
    calendar_signed: row.signed,
  };
};

export interface EmployeeRow {
  employee_id: number;
  full_name: string;
  employee_code: string;
  branch_id: number | null;
  branch_name: string | null;
  position: string | null;
  hire_date: string | null;
  has_schedule: boolean;
  eligible: boolean;
  seniority_years: number;
  annual_entitlement: number;
  quota_days: number;
  carried_in_days: number;
  adjustment_days: number;
  used_days: number;
  pending_days: number;
  available_days: number;
  legal_balance: number;
  requests: number;
  privileged: boolean;
}

export interface EmployeesFilter {
  semesterId: number;
  branchId?: number | undefined;
  search?: string | undefined;
  onlyMissingData?: boolean | undefined;
  onlyWithoutRequest?: boolean | undefined;
  page: number;
  limit: number;
}

export const listEmployeesForSemester = async (filter: EmployeesFilter) => {
  const semester = await getSemester(filter.semesterId);
  const cutoff = await vacationExpiryCutoff();
  const params: unknown[] = [semester.id, semester.start_date, semester.end_date, cutoff];
  const where: string[] = ['e.is_active'];
  if (filter.branchId) {
    params.push(filter.branchId);
    where.push(`e.branch_id = $${params.length}`);
  }
  if (filter.search) {
    params.push(`%${filter.search.replace(/[%_\\]/g, '\\$&')}%`);
    where.push(`(e.full_name ILIKE $${params.length} OR e.employee_code ILIKE $${params.length})`);
  }
  if (filter.onlyMissingData) {
    where.push(`(e.hire_date IS NULL OR NOT EXISTS (SELECT 1 FROM attendance.shift_assignments a WHERE a.employee_id = e.id
                  AND a.start_date <= $3::date AND (a.end_date IS NULL OR a.end_date >= $2::date)))`);
  }
  if (filter.onlyWithoutRequest) {
    where.push(`NOT EXISTS (SELECT 1 FROM attendance.vacation_requests r WHERE r.employee_id = e.id AND r.semester_id = $1
                  AND r.kind IN ('request', 'direct_assignment') AND r.status <> 'cancelled')`);
  }
  const whereSql = where.join(' AND ');
  // Los cuatro primeros parametros (semestre, fechas, corte) solo los usan algunos filtros: se referencian siempre.
  const total = await pool.query<{ count: string }>(
    `SELECT COUNT(*) FROM public.employees e
      WHERE ${whereSql} AND ($1::bigint > 0 OR $2::date IS NULL OR $3::date IS NULL OR $4::date IS NULL)`,
    params,
  );
  params.push(filter.limit, (filter.page - 1) * filter.limit);
  const { rows } = await pool.query<{
    employee_id: string; full_name: string; employee_code: string; branch_id: string | null; branch_name: string | null; position: string | null;
    hire_date: string | null; has_schedule: boolean; legal_balance: number; requests: number; privileged: boolean;
  }>(
    `SELECT e.id::text AS employee_id, e.full_name, e.employee_code, e.branch_id::text, u.name AS branch_name, e.position,
            e.hire_date::text AS hire_date,
            EXISTS (SELECT 1 FROM attendance.shift_assignments a WHERE a.employee_id = e.id
                     AND a.start_date <= $3::date AND (a.end_date IS NULL OR a.end_date >= $2::date)) AS has_schedule,
            COALESCE((SELECT SUM(vp.days_entitled + vp.days_adjustment - vp.days_taken) FROM attendance.vacation_periods vp
                       WHERE vp.employee_id = e.id AND vp.period_due_date >= $4::date), 0)::float8 AS legal_balance,
            (SELECT COUNT(*) FROM attendance.vacation_requests r WHERE r.employee_id = e.id AND r.semester_id = $1
               AND r.kind <> 'collective' AND r.status <> 'cancelled')::int AS requests,
            EXISTS (SELECT 1 FROM attendance.vacation_privileges p WHERE p.employee_id = e.id AND p.revoked_at IS NULL
                     AND (p.valid_until IS NULL OR p.valid_until >= CURRENT_DATE)) AS privileged
       FROM public.employees e LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id
      WHERE ${whereSql} AND ($4::date IS NULL OR TRUE)
      ORDER BY e.full_name
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  const statuses = await loadAllotmentStatus(semester.id);
  const count = Number(total.rows[0]?.count ?? 0);
  const data: EmployeeRow[] = rows.map((row) => {
    const status = statuses.get(Number(row.employee_id));
    return {
      employee_id: Number(row.employee_id),
      full_name: row.full_name,
      employee_code: row.employee_code,
      branch_id: row.branch_id === null ? null : Number(row.branch_id),
      branch_name: row.branch_name,
      position: row.position,
      hire_date: row.hire_date,
      has_schedule: row.has_schedule,
      eligible: status?.eligible ?? false,
      seniority_years: status?.seniority_years ?? 0,
      annual_entitlement: status?.annual_entitlement ?? 0,
      quota_days: status?.quota_days ?? 0,
      carried_in_days: status?.carried_in_days ?? 0,
      adjustment_days: status?.adjustment_days ?? 0,
      used_days: status?.used_days ?? 0,
      pending_days: status?.pending_days ?? 0,
      available_days: status?.available_days ?? 0,
      legal_balance: row.legal_balance,
      requests: row.requests,
      privileged: row.privileged,
    };
  });
  return {
    data,
    computed: statuses.size > 0,
    pagination: { page: filter.page, limit: filter.limit, total: count, pages: Math.max(1, Math.ceil(count / filter.limit)) },
  };
};

export interface CalendarPerson {
  employee_id: number;
  full_name: string;
  branch_name: string | null;
  position: string | null;
  status: 'approved' | 'pending' | 'collective';
}

export interface CalendarView {
  days: MonthGridDay[];
  people: Record<string, CalendarPerson[]>;
  /** Dias en que un puesto de una sucursal tiene mas personas fuera que su cupo. */
  over_quota: Record<string, string[]>;
}

export const getSemesterCalendar = async (semesterId: number, branchId: number | null, positionKey: string | null): Promise<CalendarView> => {
  const semester = await getSemester(semesterId);
  const days = await buildCalendarGrid(semester.start_date, semester.end_date);
  const { rows } = await pool.query<{
    day: string; employee_id: string; full_name: string; branch_id: string | null; branch_name: string | null; position: string | null; status: CalendarPerson['status'];
  }>(
    `SELECT x.day, x.employee_id::text, e.full_name, e.branch_id::text, u.name AS branch_name, e.position, x.status FROM (
       SELECT d::date::text AS day, i.employee_id,
              CASE WHEN r.kind = 'collective' OR t.code = 'company_rest' THEN 'collective' ELSE 'approved' END AS status
         FROM attendance.incidents i
         JOIN attendance.incident_types t ON t.id = i.incident_type_id
         LEFT JOIN attendance.vacation_requests r ON r.id = i.vacation_request_id
         CROSS JOIN LATERAL generate_series(GREATEST(i.start_date, $1::date), LEAST(i.end_date, $2::date), interval '1 day') AS d
        WHERE i.incident_status = 'authorized' AND (t.deducts_vacation OR t.code = 'company_rest') AND NOT t.is_hourly
          AND i.start_date <= $2::date AND i.end_date >= $1::date
       UNION
       SELECT d.day_date::text, r.employee_id, 'pending'
         FROM attendance.vacation_request_days d JOIN attendance.vacation_requests r ON r.id = d.request_id
        WHERE r.status = 'submitted' AND d.operation = 'add' AND d.day_date BETWEEN $1::date AND $2::date
     ) x
     JOIN public.employees e ON e.id = x.employee_id AND e.is_active
     LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id
     WHERE ($3::bigint IS NULL OR e.branch_id = $3)
     ORDER BY x.day, e.full_name`,
    [semester.start_date, semester.end_date, branchId],
  );
  const quotas = await pool.query<{ position_key: string; branch_id: string | null; max_simultaneous: number }>(
    'SELECT position_key, branch_id::text, max_simultaneous FROM attendance.vacation_position_quotas',
  );
  const settings = await getAttendanceSettings();
  const quotaOf = (key: string, branch: string | null): number =>
    quotas.rows.find((q) => q.position_key === key && q.branch_id === branch)?.max_simultaneous ??
    quotas.rows.find((q) => q.position_key === key && q.branch_id === null)?.max_simultaneous ??
    settings.vacations_default_position_quota;

  const people: Record<string, CalendarPerson[]> = {};
  const counter = new Map<string, number>();
  for (const row of rows) {
    const key = normalizePositionKey(row.position);
    if (positionKey && key !== positionKey) continue;
    (people[row.day] ??= []).push({
      employee_id: Number(row.employee_id),
      full_name: row.full_name,
      branch_name: row.branch_name,
      position: row.position,
      status: row.status,
    });
    if (row.status !== 'collective' && key) {
      const counterKey = `${row.day}|${key}|${row.branch_id ?? ''}`;
      counter.set(counterKey, (counter.get(counterKey) ?? 0) + 1);
    }
  }
  const overQuota: Record<string, string[]> = {};
  for (const [counterKey, count] of counter) {
    const [day, key, branch] = counterKey.split('|') as [string, string, string];
    if (count > quotaOf(key, branch || null)) (overQuota[day] ??= []).push(key);
  }
  return { days, people, over_quota: overQuota };
};
