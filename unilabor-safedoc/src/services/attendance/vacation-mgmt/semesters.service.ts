import pool from '../../../config/db';
import { withTransaction, type Queryable } from '../../../utils/transaction';
import { conflict, invalid, notFound } from '../attendance-errors';
import { getAttendanceSettings } from '../attendance-settings.service';
import { aniosCumplidos, diasPorAntiguedad } from '../engine/vacations';
import { semesterQuota, semesterRange } from '../engine/vacation-rules';
import { roundTo } from '../engine/time';
import { attendanceToday, loadVacationPolicy } from '../vacation-periods.service';
import { loadCollectiveCounts, type CollectiveCount } from './collective-days.service';
import { notifyMany } from './notices.service';
import { pendingDaysSql } from './pending-days.sql';

/**
 * Semestres de vacaciones (ene-jun, jul-dic) y su ventana de solicitud, que abre
 * y publica RH con fechas libres. Cada ventana tiene dos subventanas con fechas
 * propias: en la 1.a la prioridad es la antiguedad, en la 2.a la fecha de
 * solicitud. Al abrirla se fija el cupo de cada colaborador
 * (vacation_allotments): porcentaje del derecho vigente al inicio del semestre,
 * mas lo que no uso del 1.er semestre del MISMO año (cada año inicia en 0) y
 * los dias que RH mueva entre los dos semestres (transfers.service).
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
  /** 1.a subventana: prioridad por antiguedad. */
  window_opens_on: string | null;
  window_closes_on: string | null;
  /** 2.a subventana: prioridad por fecha de solicitud (opcional). */
  window2_opens_on: string | null;
  window2_closes_on: string | null;
  window_status: WindowStatus;
  window_published_at: string | null;
  window_closed_at: string | null;
  collective_applied_at: string | null;
  notes: string | null;
  /** La ventana esta abierta hoy (estado open y dentro de alguna subventana). */
  window_open_today: boolean;
  /** Subventana vigente hoy (1 o 2); null si hoy no se recibe dentro de la ventana. */
  window_tier_today: 1 | 2 | null;
}

interface SemesterRow {
  id: string; year: number; half: 1 | 2; start_date: string; end_date: string; share_percent: number;
  window_opens_on: string | null; window_closes_on: string | null; window2_opens_on: string | null;
  window2_closes_on: string | null; window_status: WindowStatus; window_published_at: Date | null; window_closed_at: Date | null; collective_applied_at: Date | null; notes: string | null;
}

const SELECT_SEMESTER = `
  SELECT id::text, year, half, start_date::text, end_date::text, share_percent::float8,
         window_opens_on::text, window_closes_on::text, window2_opens_on::text, window2_closes_on::text, window_status, window_published_at, window_closed_at,
         collective_applied_at, notes
    FROM attendance.vacation_semesters`;

export const semesterLabel = (year: number, half: number): string =>
  `${half === 1 ? 'Primer' : 'Segundo'} periodo ${year} (${half === 1 ? 'enero a junio' : 'julio a diciembre'})`;

const within = (today: string, from: string | null, to: string | null): boolean =>
  (from === null || from <= today) && (to === null || to >= today);

/** Subventana vigente: 1.a si hoy cae en sus fechas, 2.a si cae en las suyas; null fuera de ambas. */
const tierToday = (row: SemesterRow, today: string): 1 | 2 | null => {
  if (row.window_status !== 'open') return null;
  if (within(today, row.window_opens_on, row.window_closes_on)) return 1;
  if (row.window2_opens_on && within(today, row.window2_opens_on, row.window2_closes_on)) return 2;
  return null;
};

/** Ultimo dia en que se reciben solicitudes dentro de la ventana (cierre de la 2.a subventana o de la 1.a). */
export const windowLastDay = (semester: Pick<SemesterView, 'window_closes_on' | 'window2_closes_on'>): string | null =>
  semester.window2_closes_on ?? semester.window_closes_on;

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
  window2_opens_on: row.window2_opens_on,
  window2_closes_on: row.window2_closes_on,
  window_status: row.window_status,
  window_published_at: row.window_published_at ? row.window_published_at.toISOString() : null,
  window_closed_at: row.window_closed_at ? row.window_closed_at.toISOString() : null,
  collective_applied_at: row.collective_applied_at ? row.collective_applied_at.toISOString() : null,
  notes: row.notes,
  window_open_today: tierToday(row, today) !== null,
  window_tier_today: tierToday(row, today),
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

export const assertYearAllowed = async (year: number): Promise<void> => {
  const limit = Number((await attendanceToday()).slice(0, 4)) + 1;
  if (year > limit) invalid(`Solo se pueden crear semestres hasta el año siguiente al actual (${limit}).`);
};

/** Alta de semestre desde el tablero: solo hasta el año siguiente al actual. */
export const createSemester = async (year: number, half: 1 | 2): Promise<SemesterView> => {
  await assertYearAllowed(year);
  return ensureSemesterFor(semesterRange(year, half).start);
};

export interface YearCalculation {
  year: number;
  semesters: Array<{ id: number; label: string }>;
  employees: number;
  eligible: number;
}

/**
 * «Calcular vacaciones» del año: crea los dos semestres si no existen y
 * calcula el derecho y el cupo de cada colaborador activo en ambos (con la
 * antiguedad al inicio de cada semestre). Conserva los ajustes de RH. Es el
 * unico calculo general: abrir la ventana o solicitar ya no calcula nada.
 */
export const calculateYearVacations = async (year: number): Promise<YearCalculation> => {
  await assertYearAllowed(year);
  return withTransaction((client) => calculateYearVacationsTx(year, client));
};

/** «Calcular vacaciones» dentro de una transaccion ya abierta (la usa tambien la importacion del Excel). */
export const calculateYearVacationsTx = async (year: number, client: Queryable): Promise<YearCalculation> => {
  const first = await ensureSemesterFor(semesterRange(year, 1).start, client);
  const second = await ensureSemesterFor(semesterRange(year, 2).start, client);
  let employees = 0;
  for (const semester of [first, second]) employees = await computeAllotments(semester.id, client);
  const { rows } = await client.query<{ eligible: string }>(
    'SELECT COUNT(*)::text AS eligible FROM attendance.vacation_allotments WHERE semester_id = $1 AND eligible',
    [second.id],
  );
  return {
    year,
    semesters: [first, second].map((semester) => ({ id: semester.id, label: semester.label })),
    employees,
    eligible: Number(rows[0]?.eligible ?? 0),
  };
};

export interface WindowInput {
  window_opens_on: string;
  window_closes_on: string;
  window2_opens_on?: string | null | undefined;
  window2_closes_on?: string | null | undefined;
  share_percent?: number | undefined;
  notes?: string | null | undefined;
}

export const updateSemesterWindow = async (id: number, input: WindowInput): Promise<SemesterView> => {
  const semester = await getSemester(id);
  if (input.window_closes_on < input.window_opens_on) invalid('El cierre de la ventana no puede ser anterior a su apertura.');
  if (input.window_opens_on > semester.end_date) invalid('La ventana debe abrir antes de que termine el semestre.');
  const second = { opens: input.window2_opens_on ?? null, closes: input.window2_closes_on ?? null };
  if ((second.opens === null) !== (second.closes === null)) invalid('Indica la apertura y el cierre de la 2.a subventana, o deja ambas vacias.');
  if (second.opens && second.closes) {
    if (second.closes < second.opens) invalid('El cierre de la 2.a subventana no puede ser anterior a su apertura.');
    if (second.opens <= input.window_closes_on) invalid('La 2.a subventana debe abrir despues de que cierre la 1.a.');
    if (second.opens > semester.end_date) invalid('La 2.a subventana debe abrir antes de que termine el semestre.');
  }
  if (semester.window_status !== 'draft' && input.share_percent !== undefined && input.share_percent !== semester.share_percent) {
    invalid('El porcentaje del cupo solo se cambia antes de abrir la ventana (ya se calcularon los cupos).');
  }
  await pool.query(
    `UPDATE attendance.vacation_semesters
        SET window_opens_on = $2::date, window_closes_on = $3::date, window2_opens_on = $6::date, window2_closes_on = $7::date,
            share_percent = COALESCE($4, share_percent), notes = $5, updated_at = NOW()
      WHERE id = $1`,
    [id, input.window_opens_on, input.window_closes_on, input.share_percent ?? null, input.notes?.trim() || null, second.opens, second.closes],
  );
  return getSemester(id);
};

// -----------------------------------------------------------------------------
// Cupos
// -----------------------------------------------------------------------------

interface EmployeeBasis { id: string; hire_date: string | null }

/**
 * Calcula (o recalcula) el derecho y el cupo de los colaboradores activos con
 * su fecha de ingreso vigente (sin fecha: cupo 0, no elegible). Con
 * employeeIds, solo de esos. No pisa los ajustes de RH. El arrastre no se
 * guarda: se calcula en vivo al terminar el 1.er semestre (loadAllotmentStatus).
 * Solo lo dispara RH con «Calcular vacaciones» (calculateYearVacations) o la
 * correccion de una fecha de ingreso (recomputeEmployeeAllotments). Si RH
 * fijo el libre del semestre (fixed_free_days), ese libre y la elegibilidad
 * que da no cambian: solo se actualizan antiguedad y derecho de ley.
 */
export const computeAllotments = async (semesterId: number, db: Queryable = pool, employeeIds?: number[]): Promise<number> => {
  const semester = await getSemester(semesterId, db);
  const policy = await loadVacationPolicy(db);
  const employees = await db.query<EmployeeBasis>(
    `SELECT id::text, hire_date::text AS hire_date FROM public.employees
      WHERE is_active AND ($1::bigint[] IS NULL OR id = ANY($1::bigint[])) ORDER BY id`,
    [employeeIds ?? null],
  );
  const ids: number[] = [];
  const eligible: boolean[] = [];
  const years: number[] = [];
  const entitlement: number[] = [];
  const quota: number[] = [];
  for (const row of employees.rows) {
    const seniority = row.hire_date ? aniosCumplidos(row.hire_date, semester.start_date) : 0;
    const annual = diasPorAntiguedad(seniority, policy);
    ids.push(Number(row.id));
    eligible.push(seniority >= 1);
    years.push(seniority);
    entitlement.push(annual);
    quota.push(semesterQuota(annual, semester.share_percent, semester.half));
  }
  if (ids.length === 0) return 0;
  await db.query(
    `INSERT INTO attendance.vacation_allotments
       (semester_id, employee_id, eligible, seniority_years, annual_entitlement, quota_days, carried_in_days)
     SELECT $1, v.employee_id, v.eligible, v.years, v.entitlement, v.quota, 0
       FROM unnest($2::bigint[], $3::boolean[], $4::int[], $5::numeric[], $6::numeric[])
            AS v(employee_id, eligible, years, entitlement, quota)
     ON CONFLICT (semester_id, employee_id) DO UPDATE
       -- Con libre fijado por RH, la elegibilidad la da ese libre (puede solicitar si tiene dias).
       SET eligible = CASE WHEN attendance.vacation_allotments.fixed_free_days IS NULL THEN EXCLUDED.eligible
                           ELSE attendance.vacation_allotments.fixed_free_days > 0 END,
           seniority_years = EXCLUDED.seniority_years,
           annual_entitlement = EXCLUDED.annual_entitlement, quota_days = EXCLUDED.quota_days,
           carried_in_days = EXCLUDED.carried_in_days, updated_at = NOW()`,
    [semesterId, ids, eligible, years, entitlement, quota],
  );
  return ids.length;
};

/**
 * Tras corregir la fecha de ingreso: recalcula el cupo del colaborador en los
 * semestres que aun no terminan y ya tienen cupos calculados (en orden, para que
 * el 2.o tome lo que no uso del 1.o). Los demas siguen proyectandose al vuelo.
 */
export const recomputeEmployeeAllotments = async (employeeId: number): Promise<number[]> => {
  const today = await attendanceToday();
  const { rows } = await pool.query<{ id: string }>(
    `SELECT s.id::text FROM attendance.vacation_semesters s
      WHERE s.end_date >= $1::date
        AND EXISTS (SELECT 1 FROM attendance.vacation_allotments a WHERE a.semester_id = s.id)
      ORDER BY s.start_date`,
    [today],
  );
  const ids = rows.map((row) => Number(row.id));
  for (const id of ids) await computeAllotments(id, pool, [employeeId]);
  return ids;
};

export interface AllotmentStatus {
  allotment_id: number | null;
  employee_id: number;
  eligible: boolean;
  seniority_years: number;
  annual_entitlement: number;
  /** Cupo para elegir, SIN los dias colectivos (Semana Santa…): el libre que fijo RH o el de ley menos los colectivos. */
  quota_days: number;
  /** Libre del semestre fijado por RH (ya sin dias colectivos); null = calculo normal. */
  fixed_free_days: number | null;
  fixed_reason: string | null;
  carried_in_days: number;
  adjustment_days: number;
  adjustment_reason: string | null;
  /** Dias movidos por RH entre los semestres del año: + lo que entra, - lo que sale. */
  transfer_days: number;
  /** Dias usados SIN los colectivos (esos van en collective_days). */
  used_days: number;
  pending_days: number;
  /** Dias colectivos (Semana Santa...) que le descuentan en el semestre, aplicados o no: aparte del cupo. */
  collective_days: number;
  available_days: number;
}

/** Cupo, usado y pendiente de cada colaborador en el semestre (de uno si se indica). */
export const loadAllotmentStatus = async (
  semesterId: number,
  employeeId: number | null = null,
  db: Queryable = pool,
): Promise<Map<number, AllotmentStatus>> => {
  const today = await attendanceToday();
  const { rows } = await db.query<{
    id: string; employee_id: string; eligible: boolean; seniority_years: number; annual_entitlement: number;
    quota_days: number; fixed_free_days: number | null; fixed_reason: string | null; carried_in_days: number;
    adjustment_days: number; adjustment_reason: string | null; transfer_days: number; used: number; pending: number;
    prev_free: number | null; prev_ended: boolean | null; prev_fixed: boolean | null;
  }>(
    // Arrastre en vivo, solo en el 2.o semestre: lo que quedo del 1.o del mismo año
    // (cupo + ajuste + movido - usado - colectivos por aplicar). Si sobra, pasa al
    // terminar el 1.o; si falta (adelanto, dias movidos ya ocupados), se descuenta
    // desde ya: asi el año nunca suma mas que sus cupos (los dias extra van como ajuste).
    `WITH transfers AS (
       SELECT employee_id, semester_id, SUM(days) AS days FROM (
         SELECT employee_id, to_semester_id AS semester_id, days FROM attendance.vacation_allotment_transfers WHERE cancelled_at IS NULL
         UNION ALL
         SELECT employee_id, from_semester_id, -days FROM attendance.vacation_allotment_transfers WHERE cancelled_at IS NULL
       ) moved GROUP BY employee_id, semester_id
     )
     SELECT a.id::text, a.employee_id::text, a.eligible, a.seniority_years, a.annual_entitlement::float8,
            a.quota_days::float8, a.fixed_free_days::float8, a.fixed_reason, a.adjustment_days::float8, a.adjustment_reason,
            prev.free_days::float8 AS prev_free, prev.ended AS prev_ended, prev.fixed AS prev_fixed,
            COALESCE(tr.days, 0)::float8 AS transfer_days,
            COALESCE((SELECT SUM(i.days) FROM attendance.incidents i
                        JOIN attendance.incident_types t ON t.id = i.incident_type_id
                       WHERE i.employee_id = a.employee_id AND i.incident_status = 'authorized'
                         AND t.deducts_vacation AND NOT t.is_hourly
                         AND i.start_date BETWEEN s.start_date AND s.end_date), 0)::float8 AS used,
            COALESCE((SELECT SUM(${pendingDaysSql('r')}) FROM attendance.vacation_requests r
                       WHERE r.employee_id = a.employee_id AND r.semester_id = s.id AND r.status = 'submitted'), 0)::float8 AS pending
       FROM attendance.vacation_allotments a
       JOIN attendance.vacation_semesters s ON s.id = a.semester_id
       LEFT JOIN transfers tr ON tr.employee_id = a.employee_id AND tr.semester_id = a.semester_id
       LEFT JOIN LATERAL (
         SELECT free.days AS free_days, ps.end_date < $3::date AS ended, pa.fixed_free_days IS NOT NULL AS fixed
           FROM attendance.vacation_semesters ps
           JOIN attendance.vacation_allotments pa ON pa.semester_id = ps.id AND pa.employee_id = a.employee_id
           LEFT JOIN transfers ptr ON ptr.employee_id = pa.employee_id AND ptr.semester_id = ps.id
          CROSS JOIN LATERAL (
            -- Con libre fijado, los colectivos que descuentan se suman en carriedFrom (cupo efectivo).
            SELECT COALESCE(pa.fixed_free_days, pa.quota_days) + pa.adjustment_days + COALESCE(ptr.days, 0) - COALESCE((
                     SELECT SUM(i.days) FROM attendance.incidents i
                       JOIN attendance.incident_types t ON t.id = i.incident_type_id
                      WHERE i.employee_id = pa.employee_id AND i.incident_status = 'authorized'
                        AND t.deducts_vacation AND NOT t.is_hourly
                        AND i.start_date BETWEEN ps.start_date AND ps.end_date), 0) AS days
          ) free
          WHERE s.half = 2 AND ps.year = s.year AND ps.half = 1
       ) prev ON TRUE
      WHERE a.semester_id = $1 AND ($2::bigint IS NULL OR a.employee_id = $2)`,
    [semesterId, employeeId, today],
  );
  const counts = await loadSemesterCollective(semesterId, employeeId, db);
  return new Map(
    rows.map((row) => {
      const id = Number(row.employee_id);
      const current = counts.current.get(id);
      const previous = counts.previous.get(id);
      // Colectivos que descuentan: todos (deducted) y los aun no aplicados (pending). Se muestran
      // aparte del cupo y de lo usado; el libre es el mismo de siempre.
      const deducted = current?.deducted ?? 0;
      const collective = current?.pending ?? 0;
      const appliedCollective = deducted - collective;
      const quota = effectiveQuota(row.quota_days, row.fixed_free_days, current);
      const prevFree = row.prev_free === null ? null : row.prev_free + (row.prev_fixed ? previous?.deducted ?? 0 : 0);
      const carried = carriedFrom(prevFree, row.prev_ended, previous?.pending ?? 0);
      return [
        id,
        {
          allotment_id: Number(row.id),
          employee_id: Number(row.employee_id),
          eligible: row.eligible,
          seniority_years: row.seniority_years,
          annual_entitlement: row.annual_entitlement,
          quota_days: roundTo(quota - deducted, 1),
          fixed_free_days: row.fixed_free_days,
          fixed_reason: row.fixed_reason,
          carried_in_days: roundTo(carried, 1),
          adjustment_days: row.adjustment_days,
          adjustment_reason: row.adjustment_reason,
          transfer_days: row.transfer_days,
          used_days: roundTo(row.used - appliedCollective, 1),
          pending_days: row.pending,
          collective_days: deducted,
          available_days: roundTo(quota + carried + row.adjustment_days + row.transfer_days - row.used - row.pending - collective, 1),
        },
      ];
    }),
  );
};

/**
 * Cupo efectivo del semestre. Con libre fijado por RH, se le suman los dias
 * colectivos que le descuentan (aplicados o no): asi, al restarlos (por aplicar
 * o ya registrados como usados), el «Libre» queda en lo que fijo RH.
 */
const effectiveQuota = (quota: number, fixed: number | null, collective: CollectiveCount | undefined): number =>
  fixed === null ? quota : roundTo(fixed + (collective?.deducted ?? 0), 1);

/** Lo que pasa del 1.er semestre: si sobra, al terminar; si falta, desde ya. Sin 1.er semestre, 0. */
const carriedFrom = (prevFree: number | null, prevEnded: boolean | null, prevCollective: number): number => {
  if (prevFree === null) return 0;
  const free = prevFree - prevCollective;
  return prevEnded ? free : Math.min(0, free);
};

/** Dias colectivos que descuentan (todos y los aun no aplicados): en este semestre y, si es el 2.o, en el 1.o del mismo año. */
const loadSemesterCollective = async (
  semesterId: number,
  employeeId: number | null,
  db: Queryable,
): Promise<{ current: Map<number, CollectiveCount>; previous: Map<number, CollectiveCount> }> => {
  const semester = await getSemester(semesterId, db);
  const ids = employeeId === null ? null : [employeeId];
  const current = await loadCollectiveCounts({ start: semester.start_date, end: semester.end_date }, ids, db);
  const previous = semester.half === 2 ? await loadCollectiveCounts(semesterRange(semester.year, 1), ids, db) : new Map<number, CollectiveCount>();
  return { current, previous };
};

/** ¿RH ya calculo las vacaciones de este semestre («Calcular vacaciones»)? */
const hasAllotments = async (semesterId: number, db: Queryable = pool): Promise<boolean> => {
  const { rows } = await db.query('SELECT 1 FROM attendance.vacation_allotments WHERE semester_id = $1 LIMIT 1', [semesterId]);
  return rows.length > 0;
};

/**
 * Cupo de un colaborador. Nunca se calcula al vuelo: si RH aun no pulsa
 * «Calcular vacaciones» para el año, no hay cupo y no se puede solicitar.
 */
export const getEmployeeAllotment = async (semesterId: number, employeeId: number, db: Queryable = pool): Promise<AllotmentStatus> => {
  const status = (await loadAllotmentStatus(semesterId, employeeId, db)).get(employeeId);
  if (!status && !(await hasAllotments(semesterId, db))) {
    const semester = await getSemester(semesterId, db);
    return conflict(`Recursos Humanos aun no calcula las vacaciones del ${semester.label.toLowerCase()}.`);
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

/**
 * Abre y publica la ventana y avisa a todos los que tienen derecho. No calcula
 * cupos: RH debe haber pulsado antes «Calcular vacaciones» para el año.
 */
export const openWindow = async (id: number, userId: string): Promise<{ semester: SemesterView; notified: number }> => {
  const semester = await getSemester(id);
  if (semester.window_status === 'open') conflict('La ventana ya esta abierta.');
  if (!semester.window_opens_on || !semester.window_closes_on) invalid('Define las fechas de apertura y cierre de la ventana.');
  if (!(await hasAllotments(id))) conflict(`Primero pulsa «Calcular vacaciones» para ${semester.year}: el semestre aun no tiene cupos.`);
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
        `${windowText(opened)} puedes y debes enviar tu ` +
        `solicitud de vacaciones (REH-REG-016) para el ${opened.label.toLowerCase()}. Tu cupo para este semestre es de ` +
        `${status.quota_days + status.carried_in_days + status.adjustment_days + status.transfer_days} dia(s). Si no la envias en ese plazo, ` +
        'Recursos Humanos te asignara las fechas.',
    })),
  );
  return { semester: opened, notified };
};

/** Texto de las subventanas para los avisos al colaborador. */
const windowText = (semester: SemesterView): string => {
  const first = `Del ${formatDate(semester.window_opens_on)} al ${formatDate(semester.window_closes_on)} (1.a subventana, prioridad por antiguedad)`;
  if (!semester.window2_opens_on) return first;
  return `${first} y del ${formatDate(semester.window2_opens_on)} al ${formatDate(semester.window2_closes_on)} (2.a subventana, prioridad por fecha de solicitud)`;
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
      body: `Aun no envias tu solicitud de vacaciones. La ventana cierra el ${formatDate(windowLastDay(semester))}.`,
    })),
  );
};

export { attendanceToday };

export interface UnscheduledEmployee {
  employee_id: number;
  full_name: string;
  position: string | null;
  branch_name: string | null;
  available_days: number;
  has_request: boolean;
}

/**
 * Colaboradores con derecho que aun tienen dias del cupo sin programar en el
 * semestre (ni aprobados ni en analisis). Al cerrar la ventana RH les asigna las
 * fechas directamente para que no queden dias sin calendarizar.
 */
export const listUnscheduled = async (semesterId: number): Promise<UnscheduledEmployee[]> => {
  const statuses = [...(await loadAllotmentStatus(semesterId)).values()].filter((status) => status.eligible && status.available_days > 0);
  if (statuses.length === 0) return [];
  const withoutRequest = new Set((await listWithoutRequest(semesterId)).map(String));
  const { rows } = await pool.query<{ id: string; full_name: string; position: string | null; branch_name: string | null }>(
    `SELECT e.id::text, e.full_name, COALESCE(pp.name, e.position) AS position, u.name AS branch_name
       FROM public.employees e
       LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id
       LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id
      WHERE e.id = ANY($1::bigint[])`,
    [statuses.map((status) => status.employee_id)],
  );
  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  return statuses
    .map((status) => {
      const row = byId.get(status.employee_id);
      return {
        employee_id: status.employee_id,
        full_name: row?.full_name ?? '',
        position: row?.position ?? null,
        branch_name: row?.branch_name ?? null,
        available_days: status.available_days,
        has_request: !withoutRequest.has(String(status.employee_id)),
      };
    })
    .sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'));
};
