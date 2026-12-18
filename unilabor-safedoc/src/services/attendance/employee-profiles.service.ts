import type { PoolClient } from 'pg';
import pool from '../../config/db';
import type {
  EmployeesQuery,
  UpdateEmployeeProfileInput,
} from '../../schemas/attendance/employees.schema';
import { buildPaginatedResult, resolvePagination } from '../../utils/pagination';
import { withTransaction, type Queryable } from '../../utils/transaction';
import { registerAuditEvent } from '../audit.service';
import { resyncDraftSignersQuietly } from '../rh-supervision-signers.service';
import { conflict, invalid, notFound } from './attendance-errors';
import { triggerEmployeeDeviceSync } from './device-reconcile.service';
import { isDeviceNumber } from './device-number';
import { getAttendanceSettings } from './attendance-settings.service';
import { OVERTIME_RULE_SELECT, setEmployeeOvertimeRule, type EmployeeOvertimeRule } from './overtime-rules.service';
import { assignEmployerTo } from './employers.service';
import { EMPLOYEE_ORDER_BY } from './employee-sort';
import { maskCurp } from './identity';
import { UNLINKED_PUNCHES_COUNT } from './unlinked-punches.service';
import { syncVacationPeriodsForEmployee } from './vacation-periods.service';
import { recomputeEmployeeAllotments } from './vacation-mgmt/semesters.service';

/** Colaboradores de RH habilitados (o no) para el control de asistencia. */

export type SyncStatus = 'not_applicable' | 'pending' | 'synced' | 'error';

export interface AttendanceEmployee {
  id: number;
  employee_code: string;
  full_name: string;
  email: string | null;
  area: string | null;
  /** Puesto principal (Vacaciones > Colaboradores); si no tiene, el texto del expediente de RH. */
  position: string | null;
  is_active: boolean;
  branch_id: number | null;
  branch_name: string | null;
  hire_date: string | null;
  is_enabled: boolean;
  device_employee_number: string | null;
  suggested_device_number: string | null;
  device_sync_status: SyncStatus;
  device_sync_error: string | null;
  device_synced_at: string | null;
  has_schedule: boolean;
  number_locked: boolean;
  has_face_photo: boolean;
  face_photo_updated_at: string | null;
  face_sync_status: SyncStatus;
  face_sync_error: string | null;
  /** Relojes (sucursales) donde se registra: la base y las adicionales, con su estado de sincronizacion. */
  device_branches: DeviceBranchView[];
  /** Con que metodos biometricos puede checar (por lo registrado en DocSafe y las checadas que ya hizo). */
  biometrics: { fingerprint: boolean; face: boolean };
  /** Patron actual (o el proximo, si su fecha aun no llega). */
  employer: { id: number; legal_name: string; start_date: string } | null;
  /** CURP parcialmente oculta; la completa requiere ATTENDANCE.IDENTITY.MANAGE. */
  curp_masked: string | null;
  /** Aviso de privacidad vigente y su firma; null = no hay aviso vigente. */
  privacy_notice: { version: number; signed_at: string | null } | null;
  /** Desde cuando retiro su consentimiento biometrico; null = vigente. */
  biometrics_withdrawn_at: string | null;
  /** Fecha de baja en RH. */
  terminated_on: string | null;
  /** Regla propia de horas extra (la ultima capturada); null = usa la global. */
  overtime_rule: { rule: EmployeeOvertimeRule; start_date: string } | null;
  /** Checadas de su numero que llegaron antes de asignarselo y siguen sin dueño. */
  unlinked_punches: number;
}

export interface DeviceBranchView {
  branch_id: number;
  branch_name: string | null;
  /** Seleccionada a mano como adicional a la sucursal base. */
  is_extra: boolean;
  sync_status: SyncStatus;
  sync_error: string | null;
  face_sync_status: SyncStatus;
  face_sync_error: string | null;
  on_device: boolean;
}


/** El numero de empleado se SUGIERE desde el codigo de empleado (nunca se asigna solo). */
export const suggestDeviceNumber = (employeeCode: string | null | undefined): string | null => {
  const code = (employeeCode ?? '').trim();
  return isDeviceNumber(code) ? code : null;
};

export interface ProfileState {
  is_enabled: boolean;
  device_employee_number: string | null;
  branch_id: number | null;
}

/** Mensaje si el estado final no permite habilitar; null si es valido. */
export const enableViolation = (state: ProfileState): string | null => {
  if (!state.is_enabled) return null;
  if (state.branch_id === null) return 'Asigna una sucursal antes de habilitar al colaborador.';
  if (!state.device_employee_number) return 'Captura el numero de empleado antes de habilitar al colaborador.';
  return null;
};

/** Estado de sincronizacion con el reloj tras un cambio; null = no cambia. */
export const nextSyncStatus = (before: ProfileState, after: ProfileState, onTerminal = false): SyncStatus | null => {
  const changed =
    before.is_enabled !== after.is_enabled ||
    before.branch_id !== after.branch_id ||
    (before.device_employee_number ?? '').toUpperCase() !== (after.device_employee_number ?? '').toUpperCase();
  if (!changed) return null;
  // Deshabilitado pero todavia dado de alta en el reloj: queda pendiente de baja.
  return after.is_enabled || onTerminal ? 'pending' : 'not_applicable';
};

const SCHEDULE_EXISTS = `EXISTS (
  SELECT 1 FROM attendance.shift_assignments sa
   WHERE sa.employee_id = e.id AND sa.shift_id IS NOT NULL
     AND (sa.end_date IS NULL OR sa.end_date >= CURRENT_DATE))`;

const HAS_EMPLOYER = 'EXISTS (SELECT 1 FROM attendance.employee_employers ee WHERE ee.employee_id = e.id AND ee.end_date IS NULL)';

const PENDING_NOTICE = `EXISTS (
  SELECT 1 FROM attendance.privacy_notices pn
   WHERE pn.withdrawn_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM attendance.privacy_notice_signatures ps WHERE ps.notice_id = pn.id AND ps.employee_id = e.id))`;

/** Al retirar su consentimiento se borro del reloj lo registrado antes: ya no cuenta como metodo para checar. */
const AFTER_WITHDRAWAL = `> COALESCE((SELECT MAX(bc.created_at) FROM attendance.biometric_consent_events bc
                                WHERE bc.employee_id = e.id AND bc.event = 'withdrawn'), '-infinity')`;

const EMPLOYEE_SELECT = `
  SELECT e.id::int AS id, e.employee_code, e.full_name, e.email, e.area, COALESCE(pp.name, e.position) AS position, e.is_active,
         e.branch_id::int AS branch_id, b.name AS branch_name, e.hire_date::text AS hire_date,
         COALESCE(p.is_enabled, FALSE) AS is_enabled, p.device_employee_number,
         COALESCE(p.device_sync_status, 'not_applicable') AS device_sync_status,
         p.device_sync_error,
         to_char(p.device_synced_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS device_synced_at,
         (p.face_photo_path IS NOT NULL) AS has_face_photo,
         to_char(p.face_photo_updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS face_photo_updated_at,
         COALESCE(p.face_sync_status, 'not_applicable') AS face_sync_status,
         p.face_sync_error,
         COALESCE((
           SELECT json_agg(json_build_object(
                    'branch_id', r.branch_id, 'branch_name', rb.name, 'is_extra', r.is_extra,
                    'sync_status', r.sync_status, 'sync_error', r.sync_error,
                    'face_sync_status', r.face_sync_status, 'face_sync_error', r.face_sync_error,
                    'on_device', r.synced_number IS NOT NULL) ORDER BY rb.name)
             FROM attendance.employee_device_branches r
             JOIN public.helpdesk_asset_units rb ON rb.id = r.branch_id
            WHERE r.employee_id = e.id), '[]'::json) AS device_branches,
         (EXISTS (SELECT 1 FROM attendance.agent_orders o
                   WHERE o.employee_id = e.id AND o.order_type = 'enroll_fingerprint' AND o.order_status = 'done' AND o.finished_at ${AFTER_WITHDRAWAL})
          OR EXISTS (SELECT 1 FROM attendance.punches pu
                      WHERE pu.employee_id = e.id AND pu.verification_method = 'fingerprint' AND pu.punched_at ${AFTER_WITHDRAWAL})) AS has_fingerprint,
         (EXISTS (SELECT 1 FROM attendance.employee_device_branches fr
                   WHERE fr.employee_id = e.id AND fr.face_sync_status = 'synced')
          OR EXISTS (SELECT 1 FROM attendance.agent_orders o
                      WHERE o.employee_id = e.id AND o.order_type = 'enroll_face' AND o.order_status = 'done' AND o.finished_at ${AFTER_WITHDRAWAL})
          OR EXISTS (SELECT 1 FROM attendance.punches pu
                      WHERE pu.employee_id = e.id AND pu.verification_method = 'face' AND pu.punched_at ${AFTER_WITHDRAWAL})) AS has_face,
         ${SCHEDULE_EXISTS} AS has_schedule,
         ${OVERTIME_RULE_SELECT} AS overtime_rule,
         p.biometrics_withdrawn_at, p.terminated_on::text AS terminated_on,
         (SELECT json_build_object('version', pn.version, 'signed_at', ps.signed_at)
            FROM attendance.privacy_notices pn
            LEFT JOIN attendance.privacy_notice_signatures ps ON ps.notice_id = pn.id AND ps.employee_id = e.id
           WHERE pn.withdrawn_at IS NULL) AS privacy_notice,
         p.curp, ${UNLINKED_PUNCHES_COUNT} AS unlinked_punches,
         (SELECT json_build_object('id', em.id, 'legal_name', em.legal_name, 'start_date', ee.start_date::text)
            FROM attendance.employee_employers ee JOIN attendance.employers em ON em.id = ee.employer_id
           WHERE ee.employee_id = e.id AND ee.end_date IS NULL) AS employer,
         (p.device_employee_number IS NOT NULL AND EXISTS (
           SELECT 1 FROM attendance.punches pu
            WHERE pu.employee_id = e.id OR UPPER(pu.device_employee_number) = UPPER(p.device_employee_number)
         )) AS number_locked
    FROM public.employees e
    LEFT JOIN public.helpdesk_asset_units b ON b.id = e.branch_id
    LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id
    LEFT JOIN attendance.employee_profiles p ON p.employee_id = e.id`;

type EmployeeRow = Omit<AttendanceEmployee, 'suggested_device_number' | 'biometrics' | 'curp_masked'> & {
  curp: string | null;
  has_fingerprint: boolean;
  has_face: boolean;
};

const withSuggestion = ({ has_fingerprint, has_face, curp, ...row }: EmployeeRow): AttendanceEmployee => ({
  ...row,
  suggested_device_number: suggestDeviceNumber(row.employee_code),
  curp_masked: maskCurp(curp),
  biometrics: { fingerprint: has_fingerprint && !row.biometrics_withdrawn_at, face: has_face && !row.biometrics_withdrawn_at },
});

const buildFilters = (query: EmployeesQuery): { where: string; values: unknown[] } => {
  const conditions: string[] = [];
  const values: unknown[] = [];
  const add = (sql: (n: number) => string, value: unknown) => {
    values.push(value);
    conditions.push(sql(values.length));
  };
  if (!query.include_inactive) conditions.push('e.is_active');
  if (query.branch_id !== undefined) add((n) => `e.branch_id = $${n}`, query.branch_id);
  if (query.enabled !== undefined) {
    conditions.push(query.enabled ? 'COALESCE(p.is_enabled, FALSE)' : 'NOT COALESCE(p.is_enabled, FALSE)');
  }
  if (query.sync_status !== undefined) {
    add((n) => `COALESCE(p.device_sync_status, 'not_applicable') = $${n}`, query.sync_status);
  }
  if (query.without_schedule) conditions.push(`COALESCE(p.is_enabled, FALSE) AND NOT ${SCHEDULE_EXISTS}`);
  if (query.employer_id !== undefined) {
    add((n) => `EXISTS (SELECT 1 FROM attendance.employee_employers ee WHERE ee.employee_id = e.id AND ee.end_date IS NULL AND ee.employer_id = $${n})`, query.employer_id);
  }
  if (query.without_employer) conditions.push(`NOT ${HAS_EMPLOYER}`);
  if (query.without_curp) conditions.push('p.curp IS NULL');
  if (query.without_notice) conditions.push(PENDING_NOTICE);
  if (query.search) {
    add(
      (n) => `(public.f_unaccent(e.full_name) LIKE public.f_unaccent($${n}) OR public.f_unaccent(e.employee_code) LIKE public.f_unaccent($${n}) OR public.f_unaccent(p.device_employee_number) LIKE public.f_unaccent($${n}))`,
      `%${query.search}%`,
    );
  }
  return { where: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', values };
};

export const listAttendanceEmployees = async (query: EmployeesQuery) => {
  const { page, limit, offset } = resolvePagination(query);
  const { where, values } = buildFilters(query);
  const [data, count] = await Promise.all([
    pool.query(`${EMPLOYEE_SELECT} ${where} ORDER BY ${EMPLOYEE_ORDER_BY[query.sort]} LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [
      ...values,
      limit,
      offset,
    ]),
    pool.query(
      `SELECT COUNT(*) AS total FROM public.employees e
         LEFT JOIN attendance.employee_profiles p ON p.employee_id = e.id ${where}`,
      values,
    ),
  ]);
  return buildPaginatedResult(data.rows.map(withSuggestion), count.rows[0]?.total, page, limit);
};

export const getAttendanceEmployee = async (id: number, db: Queryable = pool): Promise<AttendanceEmployee> => {
  const { rows } = await db.query(`${EMPLOYEE_SELECT} WHERE e.id = $1`, [id]);
  const row = rows[0];
  return row ? withSuggestion(row) : notFound('Colaborador no encontrado.');
};

export const getEmployeeCurp = async (id: number): Promise<string | null> => {
  const { rows } = await pool.query<{ curp: string | null }>(
    'SELECT p.curp FROM public.employees e LEFT JOIN attendance.employee_profiles p ON p.employee_id = e.id WHERE e.id = $1',
    [id],
  );
  return rows[0] ? rows[0].curp : notFound('Colaborador no encontrado.');
};

export interface EmployeesSummary {
  enabled: number;
  without_branch: number;
  without_device_number: number;
  pending_sync: number;
  without_schedule: number;
  sync_error: number;
  /** Datos obligatorios del registro de jornada: cuentan a todo el personal activo, habilitado o no. */
  without_employer: number;
  without_curp: number;
  /** Personal activo sin firmar el aviso vigente (0 sin aviso vigente). */
  without_notice: number;
}

export const getEmployeesSummary = async (branchId?: number): Promise<EmployeesSummary> => {
  const values: unknown[] = [];
  let branchFilter = '';
  if (branchId !== undefined) {
    values.push(branchId);
    branchFilter = 'AND e.branch_id = $1';
  }
  const { rows } = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE p.is_enabled)::int AS enabled,
            COUNT(*) FILTER (WHERE p.is_enabled AND e.branch_id IS NULL)::int AS without_branch,
            COUNT(*) FILTER (WHERE p.is_enabled AND p.device_employee_number IS NULL)::int AS without_device_number,
            COUNT(*) FILTER (WHERE p.is_enabled AND p.device_sync_status = 'pending')::int AS pending_sync,
            COUNT(*) FILTER (WHERE p.is_enabled AND NOT ${SCHEDULE_EXISTS})::int AS without_schedule,
            COUNT(*) FILTER (WHERE p.is_enabled AND p.device_sync_status = 'error')::int AS sync_error,
            COUNT(*) FILTER (WHERE NOT ${HAS_EMPLOYER})::int AS without_employer,
            COUNT(*) FILTER (WHERE p.curp IS NULL)::int AS without_curp,
            COUNT(*) FILTER (WHERE ${PENDING_NOTICE})::int AS without_notice
       FROM public.employees e
       LEFT JOIN attendance.employee_profiles p ON p.employee_id = e.id
      WHERE e.is_active ${branchFilter}`,
    values,
  );
  return rows[0] as EmployeesSummary;
};

const isUniqueViolation = (error: unknown): boolean => (error as { code?: string })?.code === '23505';

const assertBranchExists = async (db: Queryable, branchId: number): Promise<void> => {
  const { rows } = await db.query('SELECT 1 FROM public.helpdesk_asset_units WHERE id = $1 AND is_active', [branchId]);
  if (rows.length === 0) invalid('La sucursal indicada no existe o esta inactiva.');
};

const assertDeviceNumberFree = async (db: Queryable, employeeId: number, deviceNumber: string): Promise<void> => {
  const { rows } = await db.query(
    `SELECT e.full_name FROM attendance.employee_profiles p JOIN public.employees e ON e.id = p.employee_id
      WHERE upper(p.device_employee_number) = upper($1) AND p.employee_id <> $2`,
    [deviceNumber, employeeId],
  );
  if (rows.length > 0) conflict(`El numero de empleado ${deviceNumber} ya lo usa ${rows[0].full_name}.`);
};

const sameNumber = (a: string | null, b: string | null): boolean => (a ?? '').toUpperCase() === (b ?? '').toUpperCase();

/** Con checadas registradas el numero de empleado queda fijo: es el vinculo de la evidencia con la persona. */
const assertNumberEditable = async (
  db: Queryable,
  employeeId: number,
  before: string | null,
  after: string | null,
): Promise<void> => {
  if (!before || sameNumber(before, after)) return;
  const { rows } = await db.query(
    `SELECT 1 FROM attendance.punches WHERE employee_id = $1 OR UPPER(device_employee_number) = UPPER($2) LIMIT 1`,
    [employeeId, before],
  );
  if (rows.length > 0) {
    conflict(`El numero de empleado ${before} ya tiene checadas y no se puede cambiar.`);
  }
};

interface StoredEmployee extends ProfileState {
  is_active: boolean;
  hire_date: string | null;
  /** Esta dado de alta en algun reloj (si se deshabilita, queda pendiente de baja). */
  on_terminal: boolean;
}

const loadStoredState = async (db: Queryable, employeeId: number, lock: boolean): Promise<StoredEmployee> => {
  const { rows } = await db.query(
    `SELECT e.is_active, e.branch_id::int AS branch_id, e.hire_date::text AS hire_date,
            COALESCE(p.is_enabled, FALSE) AS is_enabled, p.device_employee_number,
            EXISTS (SELECT 1 FROM attendance.employee_device_branches r
                     WHERE r.employee_id = e.id AND r.synced_number IS NOT NULL) AS on_terminal
       FROM public.employees e
       LEFT JOIN attendance.employee_profiles p ON p.employee_id = e.id
      WHERE e.id = $1 ${lock ? 'FOR UPDATE OF e' : ''}`,
    [employeeId],
  );
  return rows[0] ?? notFound('Colaborador no encontrado.');
};

/** Fusiona el cambio parcial sobre el estado guardado (sin asignar undefined). */
export const mergeProfileState = (before: StoredEmployee, input: UpdateEmployeeProfileInput): StoredEmployee => ({
  ...before,
  ...(input.is_enabled !== undefined ? { is_enabled: input.is_enabled } : {}),
  ...(input.device_employee_number !== undefined ? { device_employee_number: input.device_employee_number } : {}),
  ...(input.branch_id !== undefined ? { branch_id: input.branch_id } : {}),
  ...(input.hire_date !== undefined ? { hire_date: input.hire_date } : {}),
});

const writeEmployeeAndProfile = async (
  client: PoolClient,
  employeeId: number,
  before: StoredEmployee,
  after: StoredEmployee,
): Promise<void> => {
  await assertNumberEditable(client, employeeId, before.device_employee_number, after.device_employee_number);
  if (before.branch_id !== after.branch_id || before.hire_date !== after.hire_date) {
    await client.query('UPDATE public.employees SET branch_id = $2, hire_date = $3 WHERE id = $1', [
      employeeId,
      after.branch_id,
      after.hire_date,
    ]);
  }
  const syncStatus = nextSyncStatus(before, after, before.on_terminal);
  await client.query(
    `INSERT INTO attendance.employee_profiles (employee_id, is_enabled, device_employee_number, device_sync_status)
     VALUES ($1, $2, $3, COALESCE($4, 'not_applicable'))
     ON CONFLICT (employee_id) DO UPDATE SET
       is_enabled = EXCLUDED.is_enabled,
       device_employee_number = EXCLUDED.device_employee_number,
       device_sync_status = COALESCE($4, attendance.employee_profiles.device_sync_status),
       device_sync_error = CASE WHEN $4 IS NULL THEN attendance.employee_profiles.device_sync_error ELSE NULL END,
       device_sync_attempts = CASE WHEN $4 IS NULL THEN attendance.employee_profiles.device_sync_attempts ELSE 0 END`,
    [employeeId, after.is_enabled, after.device_employee_number, syncStatus],
  );
  if (syncStatus !== null) {
    // Un cambio relevante da otra oportunidad a los reintentos automaticos de todos sus relojes.
    await client.query(
      'UPDATE attendance.employee_device_branches SET sync_attempts = 0, face_sync_attempts = 0 WHERE employee_id = $1',
      [employeeId],
    );
  }
};

const auditEmployee = (userId: string, action: string, employeeId: number, metadata: Record<string, unknown>) =>
  registerAuditEvent({
    user_id: userId,
    action,
    module_code: 'ATTENDANCE',
    entity_type: 'attendance_employee_profile',
    entity_id: employeeId,
    employee_id: employeeId,
    metadata,
  }).catch(() => undefined);

/**
 * Define en que relojes MAS (ademas de la sucursal base) se registra el colaborador. Quitar uno deja la fila sin
 * seleccion y la sincronizacion lo da de baja de ese reloj; se conservan las filas para no perder el estado.
 */
const applyExtraBranches = async (
  client: PoolClient,
  employeeId: number,
  branchIds: number[],
  baseBranchId: number | null,
): Promise<void> => {
  const wanted = [...new Set(branchIds)].filter((id) => id !== baseBranchId);
  for (const id of wanted) await assertBranchExists(client, id);
  await client.query(
    `UPDATE attendance.employee_device_branches SET is_extra = FALSE, sync_attempts = 0
      WHERE employee_id = $1 AND is_extra AND NOT (branch_id = ANY($2::bigint[]))`,
    [employeeId, wanted],
  );
  if (wanted.length === 0) return;
  await client.query(
    `INSERT INTO attendance.employee_device_branches (employee_id, branch_id, is_extra, face_sync_status)
     SELECT $1, b, TRUE, CASE WHEN p.face_photo_path IS NULL THEN 'not_applicable' ELSE 'pending' END
       FROM UNNEST($2::bigint[]) AS b
       JOIN attendance.employee_profiles p ON p.employee_id = $1
     ON CONFLICT (employee_id, branch_id) DO UPDATE SET is_extra = TRUE, sync_attempts = 0, face_sync_attempts = 0`,
    [employeeId, wanted],
  );
};

export const updateAttendanceEmployee = async (
  employeeId: number,
  input: UpdateEmployeeProfileInput,
  userId: string,
): Promise<AttendanceEmployee> => {
  let hireDateChanged = false;
  try {
    await withTransaction(async (client) => {
      const before = await loadStoredState(client, employeeId, true);
      const after = mergeProfileState(before, input);
      hireDateChanged = before.hire_date !== after.hire_date;
      const violation = enableViolation(after);
      if (violation) invalid(violation);
      if (after.is_enabled && !after.is_active) invalid('No se puede habilitar a un colaborador inactivo.');
      if (input.branch_id) await assertBranchExists(client, input.branch_id);
      if (after.device_employee_number) await assertDeviceNumberFree(client, employeeId, after.device_employee_number);
      await writeEmployeeAndProfile(client, employeeId, before, after);
      if (input.extra_branch_ids !== undefined) {
        await applyExtraBranches(client, employeeId, input.extra_branch_ids, after.branch_id);
      }
      if (input.curp !== undefined) {
        await client.query('UPDATE attendance.employee_profiles SET curp = $2 WHERE employee_id = $1', [employeeId, input.curp]);
      }
      if (input.overtime_rule) await setEmployeeOvertimeRule(client, employeeId, input.overtime_rule, await getAttendanceSettings(), userId);
      if (input.employer) await assignEmployerTo(client, employeeId, input.employer, userId);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return conflict(
        (error as { constraint?: string }).constraint === 'ux_attendance_employee_profiles_curp'
          ? 'Esa CURP ya la tiene otro colaborador.'
          : 'Ese numero de empleado ya lo usa otro colaborador.',
      );
    }
    throw error;
  }
  // La CURP no se copia a la bitacora: solo que cambio.
  const { curp, ...audited } = input;
  await auditEmployee(userId, 'attendance_employee_updated', employeeId, { ...audited, ...(curp !== undefined ? { curp_changed: true } : {}) });
  // Vacaciones: con la fecha de ingreso nueva sus periodos (dias de ley) se ven al momento.
  if (hireDateChanged) await syncVacationPeriodsQuietly(employeeId, userId);
  // La sucursal de la ficha decide el Responsable del Area de sus listas ANA-REG-060 en borrador.
  if (input.branch_id !== undefined) await resyncDraftSignersQuietly({ employeeIds: [employeeId] });
  // Lo que afecta al reloj (alta, baja, numero, sucursal) se encola solo; no espera a que alguien pulse Sincronizar.
  await triggerEmployeeDeviceSync([employeeId], userId);
  return getAttendanceEmployee(employeeId);
};

/**
 * Tras cambiar la fecha de ingreso: sincroniza los periodos de vacaciones (si
 * falla, el proceso nocturno lo repara) y recalcula su cupo en los semestres
 * vigentes o futuros que ya tienen cupos (si falla, RH usa «Recalcular cupos»).
 */
const syncVacationPeriodsQuietly = async (employeeId: number, userId: string): Promise<void> => {
  try {
    const result = await syncVacationPeriodsForEmployee(employeeId);
    if (result.removed_years.length > 0 || result.kept_adjusted_years.length > 0) {
      await auditEmployee(userId, 'attendance_vacation_periods_synced', employeeId, { ...result });
    }
  } catch (error) {
    console.error(`Vacaciones: no se pudieron sincronizar los periodos del colaborador ${employeeId}:`, error);
  }
  try {
    const semesters = await recomputeEmployeeAllotments(employeeId);
    if (semesters.length > 0) await auditEmployee(userId, 'attendance_vacation_allotments_recomputed', employeeId, { semester_ids: semesters });
  } catch (error) {
    console.error(`Vacaciones: no se pudo recalcular el cupo del colaborador ${employeeId}:`, error);
  }
};

export interface BranchRow {
  id: number;
  code: string;
  name: string;
}

export const listBranches = async (): Promise<BranchRow[]> => {
  const { rows } = await pool.query<BranchRow>(
    `SELECT id::int AS id, code, name FROM public.helpdesk_asset_units
      WHERE is_active ORDER BY sort_order, name`,
  );
  return rows;
};
