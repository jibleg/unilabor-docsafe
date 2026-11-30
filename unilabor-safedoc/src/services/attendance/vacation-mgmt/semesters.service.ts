import pool from '../../../config/db';
import { withTransaction, type Queryable } from '../../../utils/transaction';
import { conflict, invalid, notFound } from '../attendance-errors';
import { getAttendanceSettings } from '../attendance-settings.service';
import { aniosCumplidos, diasPorAntiguedad } from '../engine/vacations';
import { semesterQuota, semesterRange } from '../engine/vacation-rules';
import { roundTo } from '../engine/time';
import { attendanceToday, loadVacationPolicy } from '../vacation-periods.service';
import { notifyMany } from './notices.service';

/**
 * Semestres de vacaciones (ene-jun, jul-dic) y su ventana de solicitud, que abre
 * y publica RH con fechas libres. Al abrirla se fija el cupo de cada colaborador
 * (vacation_allotments): porcentaje del derecho vigente al inicio del semestre,
 * mas lo que no uso del semestre anterior (los dias no se pierden).
 */

export type WindowStatus = 'draft' | 'open' | 'closed';

export interface SemesterView {
  id: number;
  year: number;
  half: 1 | 2;
  label: string;
  start_date: string;
  end_date: string;
  share_percent: number;
  window_opens_on: string | null;
  window_closes_on: string | null;
  window_status: WindowStatus;
  window_published_at: string | null;
  window_closed_at: string | null;
  collective_applied_at: string | null;
  notes: string | null;
  /** La ventana esta abierta hoy (estado open y dentro de sus fechas). */
  window_open_today: boolean;
}

interface SemesterRow {
  id: string; year: number; half: 1 | 2; start_date: string; end_date: string; share_percent: number;
  window_opens_on: string | null; window_closes_on: string | null; window_status: WindowStatus;
  window_published_at: Date | null; window_closed_at: Date | null; collective_applied_at: Date | null; notes: string | null;
}

const SELECT_SEMESTER = `
  SELECT id::text, year, half, start_date::text, end_date::text, share_percent::float8,
         window_opens_on::text, window_closes_on::text, window_status, window_published_at, window_closed_at,
         collective_applied_at, notes
    FROM attendance.vacation_semesters`;

export const semesterLabel = (year: number, half: number): string =>
  `${half === 1 ? 'Primer' : 'Segundo'} periodo ${year} (${half === 1 ? 'enero a junio' : 'julio a diciembre'})`;

const toView = (row: SemesterRow, today: string): SemesterView => ({
  id: Number(row.id),
  year: row.year,
  half: row.half,
  label: semesterLabel(row.year, row.half),
  start_date: row.start_date,
  end_date: row.end_date,
  share_percent: row.share_percent,
  window_opens_on: row.window_opens_on,
  window_closes_on: row.window_closes_on,
  window_status: row.window_status,
  window_published_at: row.window_published_at ? row.window_published_at.toISOString() : null,
  window_closed_at: row.window_closed_at ? row.window_closed_at.toISOString() : null,
  collective_applied_at: row.collective_applied_at ? row.collective_applied_at.toISOString() : null,
  notes: row.notes,
  window_open_today:
    row.window_status === 'open' &&
    (row.window_opens_on === null || row.window_opens_on <= today) &&
    (row.window_closes_on === null || row.window_closes_on >= today),
});

export const listSemesters = async (): Promise<SemesterView[]> => {
  const today = await attendanceToday();
  const { rows } = await pool.query<SemesterRow>(`${SELECT_SEMESTER} ORDER BY year DESC, half DESC`);
  return rows.map((row) => toView(row, today));
};

export const getSemester = async (id: number, db: Queryable = pool): Promise<SemesterView> => {
  const { rows } = await db.query<SemesterRow>(`${SELECT_SEMESTER} WHERE id = $1`, [id]);
  const row = rows[0];
  if (!row) return notFound('Semestre no encontrado.');
  return toView(row, await attendanceToday());
};

/** Semestre que contiene la fecha (lo crea si no existe, con el porcentaje de los parametros). */
export const ensureSemesterFor = async (date: string, db: Queryable = pool): Promise<SemesterView> => {
  const [year, month] = date.split('-').map(Number) as [number, number];
  const half: 1 | 2 = month <= 6 ? 1 : 2;
  const range = semesterRange(year, half);
  const settings = await getAttendanceSettings();
  await db.query(
    `INSERT INTO attendance.vacation_semesters (year, half, start_date, end_date, share_percent)
     VALUES ($1, $2, $3::date, $4::date, $5) ON CONFLICT (year, half) DO NOTHING`,
    [year, half, range.start, range.end, settings.vacations_share_percent],
  );
  const { rows } = await db.query<SemesterRow>(`${SELECT_SEMESTER} WHERE year = $1 AND half = $2`, [year, half]);
  return toView(rows[0]!, await attendanceToday());
};

export const createSemester = async (year: number, half: 1 | 2): Promise<SemesterView> =>
  ensureSemesterFor(semesterRange(year, half).start);

export interface WindowInput {
  window_opens_on: string;
  window_closes_on: string;
  share_percent?: number | undefined;
  notes?: string | null | undefined;
}

export const updateSemesterWindow = async (id: number, input: WindowInput): Promise<SemesterView> => {
  const semester = await getSemester(id);
  if (input.window_closes_on < input.window_opens_on) invalid('El cierre de la ventana no puede ser anterior a su apertura.');
  if (input.window_opens_on > semester.end_date) invalid('La ventana debe abrir antes de que termine el semestre.');
  if (semester.window_status !== 'draft' && input.share_percent !== undefined && input.share_percent !== semester.share_percent) {
    invalid('El porcentaje del cupo solo se cambia antes de abrir la ventana (ya se calcularon los cupos).');
  }
  await pool.query(
    `UPDATE attendance.vacation_semesters
        SET window_opens_on = $2::date, window_closes_on = $3::date, share_percent = COALESCE($4, share_percent),
            notes = $5, updated_at = NOW()
      WHERE id = $1`,
    [id, input.window_opens_on, input.window_closes_on, input.share_percent ?? null, input.notes?.trim() || null],
  );
  return getSemester(id);
};

// -----------------------------------------------------------------------------
// Cupos
// -----------------------------------------------------------------------------

interface EmployeeBasis { id: string; hire_date: string | null }

/** Calcula (o recalcula) el cupo de todos los colaboradores activos. No pisa los ajustes de RH. */
export const computeAllotments = async (semesterId: number, db: Queryable = pool): Promise<number> => {
  const semester = await getSemester(semesterId, db);
  const policy = await loadVacationPolicy(db);
  const employees = await db.query<EmployeeBasis>(
    'SELECT id::text, hire_date::text AS hire_date FROM public.employees WHERE is_active ORDER BY id',
  );
  const previous = await previousAvailability(semester, db);
  const ids: number[] = [];
  const eligible: boolean[] = [];
  const years: number[] = [];
  const entitlement: number[] = [];
  const quota: number[] = [];
  const carried: number[] = [];
  for (const row of employees.rows) {
    const seniority = row.hire_date ? aniosCumplidos(row.hire_date, semester.start_date) : 0;
    const annual = diasPorAntiguedad(seniority, policy);
    ids.push(Number(row.id));
    eligible.push(seniority >= 1);
    years.push(seniority);
    entitlement.push(annual);
    quota.push(semesterQuota(annual, semester.share_percent, semester.half));
    carried.push(Math.max(0, previous.get(Number(row.id)) ?? 0));
  }
  if (ids.length === 0) return 0;
  await db.query(
    `INSERT INTO attendance.vacation_allotments
       (semester_id, employee_id, eligible, seniority_years, annual_entitlement, quota_days, carried_in_days)
     SELECT $1, v.employee_id, v.eligible, v.years, v.entitlement, v.quota, v.carried
       FROM unnest($2::bigint[], $3::boolean[], $4::int[], $5::numeric[], $6::numeric[], $7::numeric[])
            AS v(employee_id, eligible, years, entitlement, quota, carried)
     ON CONFLICT (semester_id, employee_id) DO UPDATE
       SET eligible = EXCLUDED.eligible, seniority_years = EXCLUDED.seniority_years,
           annual_entitlement = EXCLUDED.annual_entitlement, quota_days = EXCLUDED.quota_days,
           carried_in_days = EXCLUDED.carried_in_days, updated_at = NOW()`,
    [semesterId, ids, eligible, years, entitlement, quota, carried],
  );
  return ids.length;
};

/** Lo que cada colaborador no uso del semestre anterior (cupo + arrastre + ajuste - usado). */
const previousAvailability = async (semester: SemesterView, db: Queryable): Promise<Map<number, number>> => {
  const year = semester.half === 1 ? semester.year - 1 : semester.year;
  const half = semester.half === 1 ? 2 : 1;
  const { rows } = await db.query<{ employee_id: string; available: number }>(
    `SELECT a.employee_id::text,
            (a.quota_days + a.carried_in_days + a.adjustment_days - COALESCE(u.used, 0))::float8 AS available
       FROM attendance.vacation_allotments a
       JOIN attendance.vacation_semesters s ON s.id = a.semester_id AND s.year = $1 AND s.half = $2
       LEFT JOIN LATERAL (
         SELECT SUM(i.days) AS used FROM attendance.incidents i
           JOIN attendance.incident_types t ON t.id = i.incident_type_id
          WHERE i.employee_id = a.employee_id AND i.incident_status = 'authorized'
            AND t.deducts_vacation AND NOT t.is_hourly AND i.start_date BETWEEN s.start_date AND s.end_date
       ) u ON TRUE`,
    [year, half],
  );
  return new Map(rows.map((row) => [Number(row.employee_id), roundTo(row.available, 1)]));
};

export interface AllotmentStatus {
  allotment_id: number | null;
  employee_id: number;
  eligible: boolean;
  seniority_years: number;
  annual_entitlement: number;
  quota_days: number;
  carried_in_days: number;
  adjustment_days: number;
  adjustment_reason: string | null;
  used_days: number;
  pending_days: number;
  available_days: number;
}

/** Cupo, usado y pendiente de cada colaborador en el semestre (de uno si se indica). */
export const loadAllotmentStatus = async (
  semesterId: number,
  employeeId: number | null = null,
  db: Queryable = pool,
): Promise<Map<number, AllotmentStatus>> => {
  const { rows } = await db.query<{
    id: string; employee_id: string; eligible: boolean; seniority_years: number; annual_entitlement: number;
    quota_days: number; carried_in_days: number; adjustment_days: number; adjustment_reason: string | null;
    used: number; pending: number;
  }>(
    `SELECT a.id::text, a.employee_id::text, a.eligible, a.seniority_years, a.annual_entitlement::float8,
            a.quota_days::float8, a.carried_in_days::float8, a.adjustment_days::float8, a.adjustment_reason,
            COALESCE((SELECT SUM(i.days) FROM attendance.incidents i
                        JOIN attendance.incident_types t ON t.id = i.incident_type_id
                       WHERE i.employee_id = a.employee_id AND i.incident_status = 'authorized'
                         AND t.deducts_vacation AND NOT t.is_hourly
                         AND i.start_date BETWEEN s.start_date AND s.end_date), 0)::float8 AS used,
            COALESCE((SELECT SUM(GREATEST(r.requested_days, 0)) FROM attendance.vacation_requests r
                       WHERE r.employee_id = a.employee_id AND r.semester_id = s.id AND r.status = 'submitted'), 0)::float8 AS pending
       FROM attendance.vacation_allotments a
       JOIN attendance.vacation_semesters s ON s.id = a.semester_id
      WHERE a.semester_id = $1 AND ($2::bigint IS NULL OR a.employee_id = $2)`,
    [semesterId, employeeId],
  );
  return new Map(
    rows.map((row) => [
      Number(row.employee_id),
      {
        allotment_id: Number(row.id),
        employee_id: Number(row.employee_id),
        eligible: row.eligible,
        seniority_years: row.seniority_years,
        annual_entitlement: row.annual_entitlement,
        quota_days: row.quota_days,
        carried_in_days: row.carried_in_days,
        adjustment_days: row.adjustment_days,
        adjustment_reason: row.adjustment_reason,
        used_days: row.used,
        pending_days: row.pending,
        available_days: roundTo(row.quota_days + row.carried_in_days + row.adjustment_days - row.used - row.pending, 1),
      },
    ]),
  );
};

/** Cupo de un colaborador; si aun no hay foto del semestre, la calcula al vuelo. */
export const getEmployeeAllotment = async (semesterId: number, employeeId: number, db: Queryable = pool): Promise<AllotmentStatus> => {
  let status = (await loadAllotmentStatus(semesterId, employeeId, db)).get(employeeId);
  if (!status) {
    await computeAllotments(semesterId, db);
    status = (await loadAllotmentStatus(semesterId, employeeId, db)).get(employeeId);
  }
  if (!status) return notFound('El colaborador no esta activo: no tiene cupo de vacaciones.');
  return status;
};

export const adjustAllotment = async (allotmentId: number, days: number, reason: string): Promise<{ employee_id: number; previous: number }> => {
  const text = reason.trim();
  if (text.length < 5) invalid('Escribe el motivo del ajuste (minimo 5 caracteres).');
  const { rows } = await pool.query<{ employee_id: string; previous: number }>(
    `UPDATE attendance.vacation_allotments a SET adjustment_days = $2, adjustment_reason = $3, updated_at = NOW()
       FROM (SELECT id, adjustment_days AS previous FROM attendance.vacation_allotments WHERE id = $1) old
      WHERE a.id = old.id
      RETURNING a.employee_id::text, old.previous::float8 AS previous`,
    [allotmentId, days, text],
  );
  const row = rows[0];
  if (!row) return notFound('Cupo no encontrado.');
  return { employee_id: Number(row.employee_id), previous: row.previous };
};

// -----------------------------------------------------------------------------
// Ventana
// -----------------------------------------------------------------------------

const formatDate = (date: string | null): string => {
  if (!date) return '';
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
};

/** Abre y publica la ventana: fija los cupos y avisa a todos los que tienen derecho. */
export const openWindow = async (id: number, userId: string): Promise<{ semester: SemesterView; notified: number }> => {
  const semester = await getSemester(id);
  if (semester.window_status === 'open') conflict('La ventana ya esta abierta.');
  if (!semester.window_opens_on || !semester.window_closes_on) invalid('Define las fechas de apertura y cierre de la ventana.');
  const wasDraft = semester.window_status === 'draft';
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE attendance.vacation_semesters
          SET window_status = 'open', window_published_at = COALESCE(window_published_at, NOW()),
              window_published_by = COALESCE(window_published_by, $2), window_closed_at = NULL, window_closed_by = NULL,
              updated_at = NOW()
        WHERE id = $1`,
      [id, userId],
    );
    if (wasDraft) await computeAllotments(id, client);
  });
  const opened = await getSemester(id);
  const statuses = await loadAllotmentStatus(id);
  const eligible = [...statuses.values()].filter((status) => status.eligible);
  const notified = await notifyMany(
    eligible.map((status) => ({
      employeeId: status.employee_id,
      semesterId: id,
      kind: 'window_opened' as const,
      title: wasDraft ? `Solicitud de vacaciones: ${opened.label}` : `Ventana de vacaciones reabierta: ${opened.label}`,
      body:
        `Del ${formatDate(opened.window_opens_on)} al ${formatDate(opened.window_closes_on)} puedes y debes enviar tu ` +
        `solicitud de vacaciones (REH-REG-016) para el ${opened.label.toLowerCase()}. Tu cupo para este semestre es de ` +
        `${status.quota_days + status.carried_in_days + status.adjustment_days} dia(s). Si no la envias en ese plazo, ` +
        'Recursos Humanos te asignara las fechas.',
    })),
  );
  return { semester: opened, notified };
};

export const closeWindow = async (id: number, userId: string): Promise<SemesterView> => {
  const semester = await getSemester(id);
  if (semester.window_status !== 'open') conflict('La ventana no esta abierta.');
  await pool.query(
    `UPDATE attendance.vacation_semesters SET window_status = 'closed', window_closed_at = NOW(), window_closed_by = $2, updated_at = NOW()
      WHERE id = $1`,
    [id, userId],
  );
  return getSemester(id);
};

/** Colaboradores con derecho que aun no envian solicitud en el semestre. */
export const listWithoutRequest = async (semesterId: number): Promise<number[]> => {
  const { rows } = await pool.query<{ employee_id: string }>(
    `SELECT a.employee_id::text FROM attendance.vacation_allotments a
       JOIN public.employees e ON e.id = a.employee_id AND e.is_active
      WHERE a.semester_id = $1 AND a.eligible
        AND NOT EXISTS (SELECT 1 FROM attendance.vacation_requests r
                         WHERE r.employee_id = a.employee_id AND r.semester_id = a.semester_id
                           AND r.kind IN ('request', 'direct_assignment') AND r.status <> 'cancelled')`,
    [semesterId],
  );
  return rows.map((row) => Number(row.employee_id));
};

/** Recordatorio a quien no ha enviado su solicitud. */
export const remindWithoutRequest = async (semesterId: number): Promise<number> => {
  const semester = await getSemester(semesterId);
  if (semester.window_status !== 'open') conflict('La ventana no esta abierta.');
  const employees = await listWithoutRequest(semesterId);
  return notifyMany(
    employees.map((employeeId) => ({
      employeeId,
      semesterId,
      kind: 'window_reminder' as const,
      title: `Recordatorio: solicitud de vacaciones ${semester.label}`,
      body: `Aun no envias tu solicitud de vacaciones. La ventana cierra el ${formatDate(semester.window_closes_on)}.`,
    })),
  );
};

export { attendanceToday };
