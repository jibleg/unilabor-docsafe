import pool from '../../../config/db';
import { runAll, type Queryable } from '../../../utils/transaction';
import { getAttendanceSettings } from '../attendance-settings.service';
import { aniosCumplidos, diasPorAntiguedad } from '../engine/vacations';
import { semesterQuota, semesterRange } from '../engine/vacation-rules';
import { roundTo } from '../engine/time';
import { attendanceToday, loadVacationPolicy } from '../vacation-periods.service';
import { pendingDaysSql } from './pending-days.sql';
import { loadAllotmentStatus, semesterLabel, type WindowStatus } from './semesters.service';

/**
 * Saldo de vacaciones por AÑO (decision de RH, 30-nov-2026): en SafeDoc las
 * vacaciones arrancan en `vacations_start_year` y cada año inicia en 0; nada
 * anterior cuenta y lo no usado de un año no pasa al siguiente. El derecho del
 * año son los cupos de sus dos semestres (antiguedad al inicio de cada uno). Si
 * RH ya abrio la ventana del semestre se usa su cupo real (vacation_allotments,
 * con ajustes y lo que paso del 1.er semestre); si no, una proyeccion.
 */

export interface YearSemesterSummary {
  semester_id: number | null;
  half: 1 | 2;
  label: string;
  window_status: WindowStatus | null;
  /** Cupo calculado al vuelo porque RH aun no abre la ventana del semestre. */
  projected: boolean;
  eligible: boolean;
  seniority_years: number;
  annual_entitlement: number;
  quota_days: number;
  carried_in_days: number;
  adjustment_days: number;
  /** Dias movidos por RH entre los semestres del año (+ entra, - sale). */
  transfer_days: number;
  used_days: number;
  pending_days: number;
  /** Dias colectivos que le descuentan en el semestre (aplicados o no), aparte del cupo. */
  collective_days: number;
  available_days: number;
}

export interface YearSummary {
  year: number;
  semesters: YearSemesterSummary[];
  /** Cupos de los dos semestres mas ajustes y movimientos de RH (lo que paso del 1.º al 2.º no se cuenta dos veces). */
  total_days: number;
  used_days: number;
  pending_days: number;
  collective_days: number;
  available_days: number;
}

interface SemesterBasis { id: string; half: 1 | 2; share_percent: number; window_status: WindowStatus }

/** Usado (incidencias autorizadas) y en analisis (solicitudes sin resolver) por colaborador en el semestre. */
const loadUsage = async (
  range: { start: string; end: string },
  semesterId: number | null,
  employeeId: number | null,
  db: Queryable,
): Promise<Map<number, { used: number; pending: number }>> => {
  const { rows } = await db.query<{ employee_id: string; used: number; pending: number }>(
    `SELECT e.id::text AS employee_id,
            COALESCE((SELECT SUM(i.days) FROM attendance.incidents i
                        JOIN attendance.incident_types t ON t.id = i.incident_type_id
                       WHERE i.employee_id = e.id AND i.incident_status = 'authorized'
                         AND t.deducts_vacation AND NOT t.is_hourly
                         AND i.start_date BETWEEN $1::date AND $2::date), 0)::float8 AS used,
            COALESCE((SELECT SUM(${pendingDaysSql('r')}) FROM attendance.vacation_requests r
                       WHERE r.employee_id = e.id AND r.semester_id = $3 AND r.status = 'submitted'), 0)::float8 AS pending
       FROM public.employees e
      WHERE e.is_active AND ($4::bigint IS NULL OR e.id = $4)`,
    [range.start, range.end, semesterId, employeeId],
  );
  return new Map(rows.map((row) => [Number(row.employee_id), { used: row.used, pending: row.pending }]));
};

/** Resumen del año de cada colaborador activo (o de uno). Antes del año de arranque, todo en 0. */
export const loadYearSummaries = async (
  year: number,
  employeeId: number | null = null,
  db: Queryable = pool,
): Promise<Map<number, YearSummary>> => {
  const [settings, policy] = await Promise.all([getAttendanceSettings(), loadVacationPolicy(db)]);
  const loadEmployees = () =>
    db.query<{ id: string; hire_date: string | null }>(
      'SELECT id::text, hire_date::text AS hire_date FROM public.employees WHERE is_active AND ($1::bigint IS NULL OR id = $1)',
      [employeeId],
    );
  const loadSemesters = () =>
    db.query<SemesterBasis>('SELECT id::text, half, share_percent::float8, window_status FROM attendance.vacation_semesters WHERE year = $1', [year]);
  // En paralelo con el pool (la BD esta en otro servidor); en orden dentro de una transaccion.
  const [employees, semesters] = db === pool ? await Promise.all([loadEmployees(), loadSemesters()]) : [await loadEmployees(), await loadSemesters()];
  const beforeStart = year < settings.vacations_start_year;
  const perHalf = await runAll(db, ([1, 2] as const).map((half) => async () => {
    const range = semesterRange(year, half);
    const semester = semesters.rows.find((row) => row.half === half) ?? null;
    const semesterId = semester ? Number(semester.id) : null;
    // Cupos calculados por RH («Calcular vacaciones»), aunque el semestre siga en borrador; si no, proyeccion.
    const real = semester ? await loadAllotmentStatus(semesterId!, employeeId, db) : null;
    const usage = await loadUsage(range, semesterId, employeeId, db);
    const share = semester?.share_percent ?? settings.vacations_share_percent;
    const map = new Map<number, YearSemesterSummary>();
    for (const employee of employees.rows) {
      const id = Number(employee.id);
      const status = real?.get(id);
      // Con cupo calculado, lo usado ya viene sin colectivos (van aparte); en proyeccion no hay colectivos.
      const used = status?.used_days ?? usage.get(id)?.used ?? 0;
      const pending = usage.get(id)?.pending ?? 0;
      const seniority = status?.seniority_years ?? (employee.hire_date ? aniosCumplidos(employee.hire_date, range.start) : 0);
      const annual = status?.annual_entitlement ?? diasPorAntiguedad(seniority, policy);
      const eligible = !beforeStart && (status?.eligible ?? seniority >= 1);
      const quota = beforeStart ? 0 : status?.quota_days ?? (eligible ? semesterQuota(annual, share, half) : 0);
      const carried = beforeStart ? 0 : status?.carried_in_days ?? 0;
      const adjustment = beforeStart ? 0 : status?.adjustment_days ?? 0;
      const transfer = beforeStart ? 0 : status?.transfer_days ?? 0;
      const collective = beforeStart ? 0 : status?.collective_days ?? 0;
      map.set(id, {
        semester_id: semesterId,
        half,
        label: semesterLabel(year, half),
        window_status: semester?.window_status ?? null,
        projected: !status,
        eligible,
        seniority_years: seniority,
        annual_entitlement: annual,
        quota_days: quota,
        carried_in_days: carried,
        adjustment_days: adjustment,
        transfer_days: transfer,
        used_days: used,
        pending_days: pending,
        collective_days: collective,
        available_days: roundTo(quota + carried + adjustment + transfer - used - pending, 1),
      });
    }
    return map;
  }));
  const result = new Map<number, YearSummary>();
  for (const employee of employees.rows) {
    const id = Number(employee.id);
    const rows = perHalf.map((map) => map.get(id)!);
    // Total del año = cupos + colectivos (el derecho completo); los colectivos se restan aparte.
    const total = roundTo(rows.reduce((sum, row) => sum + row.quota_days + row.collective_days + row.adjustment_days + row.transfer_days, 0), 1);
    const used = roundTo(rows.reduce((sum, row) => sum + row.used_days, 0), 1);
    const pending = roundTo(rows.reduce((sum, row) => sum + row.pending_days, 0), 1);
    const collective = rows.reduce((sum, row) => sum + row.collective_days, 0);
    result.set(id, {
      year,
      semesters: rows,
      total_days: total,
      used_days: used,
      pending_days: pending,
      collective_days: collective,
      available_days: roundTo(total - used - pending - collective, 1),
    });
  }
  return result;
};

/**
 * Años que se muestran: del arranque al año en curso o al ultimo que RH ya
 * calculo o abrio. Los semestres vacios (creados al navegar fechas futuras) no
 * cuentan: cada año extra son varias consultas a la BD, que esta en otro servidor.
 */
export const vacationYears = async (db: Queryable = pool): Promise<{ current: number; years: number[] }> => {
  const settings = await getAttendanceSettings();
  const today = await attendanceToday();
  const { rows } = await db.query<{ max: number | null }>(
    `SELECT MAX(s.year) AS max FROM attendance.vacation_semesters s
      WHERE s.window_status <> 'draft' OR EXISTS (SELECT 1 FROM attendance.vacation_allotments a WHERE a.semester_id = s.id)`,
  );
  const current = Math.max(settings.vacations_start_year, Number(today.slice(0, 4)));
  const last = Math.max(current, rows[0]?.max ?? current);
  const years: number[] = [];
  for (let year = settings.vacations_start_year; year <= last; year += 1) years.push(year);
  return { current, years };
};
