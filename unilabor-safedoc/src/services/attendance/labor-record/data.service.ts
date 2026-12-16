import { sqlTimeZone } from '../../../config/db-timezone';
import pool from '../../../config/db';
import type { Queryable } from '../../../utils/transaction';
import { getAttendanceSettings } from '../attendance-settings.service';
import { DAY_RESULT_LABELS } from '../engine/commitment';
import type { DayResult } from '../engine/day-calculator';
import type { DateString } from '../engine/time';
import { instantToLocalMs } from '../timezone';
import type { LaborRecord, RecordCorrection, RecordDay, RecordEmployer, RecordPerson } from './types';

/** Arma el registro de jornada desde los resultados diarios ya calculados. */

export interface RecordScope {
  /** null = sin filtrar por patron (consulta del propio colaborador). */
  employerId: number | null;
  from: DateString;
  to: DateString;
  branchId?: number | undefined;
  employeeId?: number | undefined;
}

/** Instante -> '2027-01-04T08:01:00-06:00' en la zona del modulo. */
export const toLocalIso = (instant: Date, timeZone: string): string => {
  const local = instantToLocalMs(instant, timeZone);
  const offset = Math.round((local - instant.getTime()) / 60_000);
  const sign = offset < 0 ? '-' : '+';
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${new Date(local).toISOString().slice(0, 19)}${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
};

const SOURCE_LABEL: Record<string, string> = { terminal: 'reloj', manual: 'manual', contingency: 'contingencia' };

export const CAUSE_LABEL: Record<string, string> = {
  nightly: 'Cierre automático',
  manual: 'Recálculo',
  punch: 'Checada',
  incident: 'Incidencia',
  schedule: 'Horario',
  holiday: 'Festivo',
  system: 'Sistema',
};

type Snapshot = Record<string, string | number | boolean | null>;

interface VersionRow {
  employee_id: number;
  work_date: string;
  snapshot: Snapshot;
  cause: string;
  note: string | null;
  created_at: Date;
  by_name: string | null;
}

const CORRECTION_FIELDS: Array<[key: string, label: string]> = [
  ['day_result', 'resultado'],
  ['clock_in_at', 'entrada'],
  ['clock_out_at', 'salida'],
  ['break_minutes', 'descanso_min'],
  ['ordinary_hours', 'horas_ordinarias'],
  ['overtime_hours', 'horas_extra'],
  ['unauthorized_hours', 'excedente_sin_autorizar'],
];

const correctionValue = (key: string, value: Snapshot[string] | undefined, timeZone: string): string | number | null => {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (key === 'day_result') return DAY_RESULT_LABELS[value as DayResult] ?? String(value);
  if (key === 'clock_in_at' || key === 'clock_out_at') return toLocalIso(new Date(String(value)), timeZone);
  return value;
};

/** Cambios del registro entre versiones consecutivas (de la mas antigua a la mas reciente). */
export const buildCorrections = (versions: readonly Omit<VersionRow, 'employee_id' | 'work_date'>[], timeZone: string): RecordCorrection[] => {
  const corrections: RecordCorrection[] = [];
  versions.forEach((version, index) => {
    const previous = versions[index - 1];
    if (!previous) return;
    const before: RecordCorrection['before'] = {};
    const after: RecordCorrection['after'] = {};
    for (const [key, label] of CORRECTION_FIELDS) {
      if (previous.snapshot[key] === version.snapshot[key]) continue;
      before[label] = correctionValue(key, previous.snapshot[key], timeZone);
      after[label] = correctionValue(key, version.snapshot[key], timeZone);
    }
    if (Object.keys(after).length === 0) return;
    corrections.push({
      at: toLocalIso(version.created_at, timeZone),
      cause: CAUSE_LABEL[version.cause] ?? version.cause,
      by: version.by_name,
      note: version.note,
      before,
      after,
    });
  });
  return corrections;
};

interface DayRow {
  employee_id: number;
  employee_number: string | null;
  full_name: string;
  curp: string | null;
  position: string | null;
  branch_name: string | null;
  work_date: string;
  day_result: DayResult;
  shift_start: string | null;
  shift_end: string | null;
  clock_in_at: Date | null;
  in_source: string | null;
  clock_out_at: Date | null;
  out_source: string | null;
  segments: Array<{ breaks?: Array<{ start_at: string; end_at: string }> }>;
  break_minutes: number | null;
  worked_hours: number | null;
  ordinary_hours: number | null;
  overtime_hours: number;
  unauthorized_hours: number;
  incident: string | null;
  pending_review: boolean;
}

/** Union con el tramo de patron vigente cada dia; $1 = patron, $2/$3 = periodo, $4 = sucursal, $5 = colaborador. */
const SCOPE_WHERE = `
  d.work_date BETWEEN $2::date AND $3::date
  AND ($1::bigint IS NULL OR EXISTS (
        SELECT 1 FROM attendance.employee_employers ee
         WHERE ee.employee_id = d.employee_id AND ee.employer_id = $1
           AND d.work_date >= ee.start_date AND (ee.end_date IS NULL OR d.work_date <= ee.end_date)))
  AND ($4::bigint IS NULL OR COALESCE(d.branch_id, e.branch_id) = $4)
  AND ($5::bigint IS NULL OR d.employee_id = $5)`;

const scopeValues = (scope: RecordScope): unknown[] => [scope.employerId, scope.from, scope.to, scope.branchId ?? null, scope.employeeId ?? null];

const loadEmployer = async (db: Queryable, scope: RecordScope): Promise<RecordEmployer | null> => {
  const { rows } = await db.query<RecordEmployer>(
    `SELECT em.person_type, em.legal_name, em.tax_id, em.employer_registration
       FROM attendance.employers em
      WHERE em.id = COALESCE($1::bigint, (
        SELECT ee.employer_id FROM attendance.employee_employers ee
         WHERE ee.employee_id = $2 AND ee.start_date <= $3::date ORDER BY ee.start_date DESC LIMIT 1))`,
    [scope.employerId, scope.employeeId ?? null, scope.to],
  );
  return rows[0] ?? null;
};

export const buildLaborRecord = async (scope: RecordScope, db: Queryable = pool): Promise<LaborRecord> => {
  const { timezone } = await getAttendanceSettings();
  const values = scopeValues(scope);
  const employer = await loadEmployer(db, scope);
  const days = await db.query<DayRow>(
    `SELECT d.employee_id::int AS employee_id, p.device_employee_number AS employee_number, e.full_name, p.curp,
            COALESCE(rp.name, e.position) AS position, b.name AS branch_name, d.work_date::text AS work_date, d.day_result,
            to_char(d.expected_start_time, 'HH24:MI') AS shift_start, to_char(d.expected_end_time, 'HH24:MI') AS shift_end,
            d.clock_in_at, pin.source AS in_source, d.clock_out_at, pout.source AS out_source, d.segments, d.break_minutes,
            d.worked_hours::float8 AS worked_hours, d.ordinary_hours::float8 AS ordinary_hours,
            d.overtime_hours::float8 AS overtime_hours, d.unauthorized_hours::float8 AS unauthorized_hours,
            it.name AS incident, d.has_pending_review AS pending_review
       FROM attendance.daily_results d
       JOIN public.employees e ON e.id = d.employee_id
       LEFT JOIN attendance.employee_profiles p ON p.employee_id = e.id
       LEFT JOIN public.rh_positions rp ON rp.id = e.primary_position_id
       LEFT JOIN public.helpdesk_asset_units b ON b.id = COALESCE(d.branch_id, e.branch_id)
       LEFT JOIN attendance.incidents i ON i.id = d.incident_id
       LEFT JOIN attendance.incident_types it ON it.id = i.incident_type_id
       LEFT JOIN attendance.punches pin ON pin.id = (d.calculation_detail->>'clock_in_punch_id')::bigint
       LEFT JOIN attendance.punches pout ON pout.id = (d.calculation_detail->>'clock_out_punch_id')::bigint
      WHERE ${SCOPE_WHERE}
      ORDER BY e.full_name, e.id, d.work_date`,
    values,
  );
  const versions = await db.query<VersionRow>(
    `SELECT v.employee_id::int AS employee_id, v.work_date::text AS work_date, v.snapshot, v.cause, v.note, v.created_at, u.full_name AS by_name
       FROM attendance.daily_result_versions v
       JOIN attendance.daily_results d ON d.employee_id = v.employee_id AND d.work_date = v.work_date
       JOIN public.employees e ON e.id = d.employee_id
       LEFT JOIN public.users u ON u.id = v.created_by_user_id
      WHERE ${SCOPE_WHERE}
        AND EXISTS (SELECT 1 FROM attendance.daily_result_versions x
                     WHERE x.employee_id = v.employee_id AND x.work_date = v.work_date AND x.version = 2)
      ORDER BY v.employee_id, v.work_date, v.version`,
    values,
  );

  const versionsByDay = new Map<string, VersionRow[]>();
  for (const row of versions.rows) {
    const key = `${row.employee_id}|${row.work_date}`;
    versionsByDay.set(key, [...(versionsByDay.get(key) ?? []), row]);
  }

  const people = new Map<number, RecordPerson>();
  for (const row of days.rows) {
    let person = people.get(row.employee_id);
    if (!person) {
      person = { employee_id: row.employee_id, employee_number: row.employee_number, name: row.full_name, curp: row.curp, position: row.position, branch: row.branch_name, days: [] };
      people.set(row.employee_id, person);
    }
    const day: RecordDay = {
      date: row.work_date,
      result: DAY_RESULT_LABELS[row.day_result] ?? row.day_result,
      shift_start: row.shift_start,
      shift_end: row.shift_end,
      clock_in: row.clock_in_at ? toLocalIso(row.clock_in_at, timezone) : null,
      clock_in_source: row.in_source ? SOURCE_LABEL[row.in_source] ?? row.in_source : null,
      clock_out: row.clock_out_at ? toLocalIso(row.clock_out_at, timezone) : null,
      clock_out_source: row.out_source ? SOURCE_LABEL[row.out_source] ?? row.out_source : null,
      breaks: row.segments.flatMap((segment) => segment.breaks ?? []).map((item) => ({
        start: toLocalIso(new Date(item.start_at), timezone),
        end: toLocalIso(new Date(item.end_at), timezone),
      })),
      break_minutes: row.break_minutes,
      worked_hours: row.worked_hours,
      ordinary_hours: row.ordinary_hours,
      overtime_hours: row.overtime_hours,
      unauthorized_hours: row.unauthorized_hours,
      incident: row.incident,
      pending_review: row.pending_review,
      corrections: buildCorrections(versionsByDay.get(`${row.employee_id}|${row.work_date}`) ?? [], timezone),
    };
    person.days.push(day);
  }

  const scopeNames = await db.query<{ branch: string | null; employee: string | null }>(
    `SELECT (SELECT name FROM public.helpdesk_asset_units WHERE id = $1) AS branch,
            (SELECT full_name FROM public.employees WHERE id = $2) AS employee`,
    [scope.branchId ?? null, scope.employeeId ?? null],
  );
  return {
    employer,
    period: { from: scope.from, to: scope.to },
    scope: { branch: scopeNames.rows[0]?.branch ?? null, employee: scopeNames.rows[0]?.employee ?? null },
    people: [...people.values()],
  };
};

export interface RecordIssueNotice {
  code: 'missing_curp' | 'missing_position' | 'pending_review' | 'no_records' | 'without_employer' | 'unlinked_punches';
  count: number;
  names: string[];
}

export interface RecordPreview {
  people: number;
  days: number;
  worked_hours: number;
  overtime_hours: number;
  notices: RecordIssueNotice[];
}

const MAX_NAMES = 20;

/** Cuenta lo que entraria al documento y lo que le falta, sin armarlo. */
export const previewLaborRecord = async (scope: RecordScope, db: Queryable = pool): Promise<RecordPreview> => {
  const { timezone } = await getAttendanceSettings();
  const values = scopeValues(scope);
  const people = await db.query<{ name: string; curp: boolean; position: boolean; days: number; pending: number; worked: number; overtime: number }>(
    `SELECT e.full_name AS name, (p.curp IS NOT NULL) AS curp,
            (COALESCE(rp.name, NULLIF(BTRIM(e.position), '')) IS NOT NULL) AS position,
            COUNT(*)::int AS days, COUNT(*) FILTER (WHERE d.has_pending_review)::int AS pending,
            COALESCE(SUM(d.worked_hours), 0)::float8 AS worked, SUM(d.overtime_hours)::float8 AS overtime
       FROM attendance.daily_results d
       JOIN public.employees e ON e.id = d.employee_id
       LEFT JOIN attendance.employee_profiles p ON p.employee_id = e.id
       LEFT JOIN public.rh_positions rp ON rp.id = e.primary_position_id
      WHERE ${SCOPE_WHERE}
      GROUP BY e.id, e.full_name, p.curp, rp.name, e.position
      ORDER BY e.full_name`,
    values,
  );
  const gaps = await db.query<{ kind: 'no_records' | 'without_employer'; name: string }>(
    `SELECT 'no_records' AS kind, e.full_name AS name
       FROM attendance.employee_employers ee
       JOIN public.employees e ON e.id = ee.employee_id AND e.is_active
      WHERE ee.employer_id = $1 AND ee.start_date <= $3::date AND (ee.end_date IS NULL OR ee.end_date >= $2::date)
        AND ($4::bigint IS NULL OR e.branch_id = $4) AND ($5::bigint IS NULL OR e.id = $5)
        AND NOT EXISTS (SELECT 1 FROM attendance.daily_results d
                         WHERE d.employee_id = e.id AND d.work_date BETWEEN GREATEST($2::date, ee.start_date) AND LEAST($3::date, COALESCE(ee.end_date, $3::date)))
     UNION ALL
     SELECT 'without_employer', e.full_name
       FROM public.employees e
      WHERE e.is_active AND ($4::bigint IS NULL OR e.branch_id = $4) AND ($5::bigint IS NULL OR e.id = $5)
        AND NOT EXISTS (SELECT 1 FROM attendance.employee_employers ee
                         WHERE ee.employee_id = e.id AND ee.start_date <= $3::date AND (ee.end_date IS NULL OR ee.end_date >= $2::date))
      ORDER BY 1, 2`,
    values,
  );
  const unlinked = await db.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM attendance.punches p
      WHERE p.employee_id IS NULL AND p.review_status <> 'rejected' AND ($3::bigint IS NULL OR p.branch_id = $3)
        AND p.punched_at >= ($1::date::timestamp AT TIME ZONE $4) AND p.punched_at < (($2::date + 1)::timestamp AT TIME ZONE $4)`,
    [scope.from, scope.to, scope.branchId ?? null, sqlTimeZone(timezone)],
  );

  const notice = (code: RecordIssueNotice['code'], names: string[], count = names.length): RecordIssueNotice => ({ code, count, names: names.slice(0, MAX_NAMES) });
  const { rows } = people;
  const round = (value: number): number => Math.round(value * 100) / 100;
  return {
    people: rows.length,
    days: rows.reduce((sum, row) => sum + row.days, 0),
    worked_hours: round(rows.reduce((sum, row) => sum + row.worked, 0)),
    overtime_hours: round(rows.reduce((sum, row) => sum + row.overtime, 0)),
    notices: [
      notice('missing_curp', rows.filter((row) => !row.curp).map((row) => row.name)),
      notice('missing_position', rows.filter((row) => !row.position).map((row) => row.name)),
      notice('no_records', gaps.rows.filter((row) => row.kind === 'no_records').map((row) => row.name)),
      notice('without_employer', gaps.rows.filter((row) => row.kind === 'without_employer').map((row) => row.name)),
      notice('pending_review', rows.filter((row) => row.pending > 0).map((row) => row.name), rows.reduce((sum, row) => sum + row.pending, 0)),
      notice('unlinked_punches', [], unlinked.rows[0]?.total ?? 0),
    ].filter((item) => item.count > 0),
  };
};
