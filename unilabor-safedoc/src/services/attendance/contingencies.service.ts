import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pool from '../../config/db';
import type { ContingencyInput } from '../../schemas/attendance/contingencies.schema';
import { withTransaction, type Queryable } from '../../utils/transaction';
import { insertAuditEvent } from '../audit.service';
import { conflict, invalid, notFound } from './attendance-errors';
import { getAttendanceSettings } from './attendance-settings.service';
import { recalculateRange } from './day-recalculation.service';
import { addDays } from './engine/time';
import type { PunchType } from './punch-mapping';
import { localPunchInstant } from './punches.service';
import { todayInZone } from './timezone';

/**
 * Registro alternativo: cuando el reloj no funciona la jornada se anota en la hoja
 * de contingencia y RH la captura despues, con la hora original y la hoja firmada.
 */

const STEPS: ReadonlyArray<{ field: 'in' | 'break_start' | 'break_end' | 'out'; type: PunchType }> = [
  { field: 'in', type: 'in' },
  { field: 'break_start', type: 'break_start' },
  { field: 'break_end', type: 'break_end' },
  { field: 'out', type: 'out' },
];

export interface ContingencyPunch {
  employeeId: number;
  type: PunchType;
  date: string;
  time: string;
}

/** Horas de la hoja en orden; una hora menor que la anterior es del dia siguiente (turno nocturno). */
export const expandContingencyRows = (input: Pick<ContingencyInput, 'work_date' | 'rows'>): ContingencyPunch[] =>
  input.rows.flatMap((row) => {
    let date = input.work_date;
    let previous: string | null = null;
    return STEPS.flatMap(({ field, type }) => {
      const time = row[field];
      if (!time) return [];
      if (previous !== null && time < previous) {
        if (date !== input.work_date) invalid('Revisa el orden de las horas: entrada, descanso y salida.');
        date = addDays(date, 1);
      }
      previous = time;
      return [{ employeeId: row.employee_id, type, date, time }];
    });
  });

export interface ContingencyFile {
  path: string;
  originalname: string;
  mimetype: string;
  size: number;
}

export interface ContingencyResult {
  id: number;
  people: number;
  punches: number;
  /** false: se guardo, pero hay que recalcular los dias desde «Dias». */
  recalculated: boolean;
}

const saveContingency = async (db: Queryable, input: ContingencyInput, file: ContingencyFile, sha256: string, userId: string, timeZone: string): Promise<{ id: number; punches: number }> => {
  const branch = await db.query('SELECT 1 FROM public.helpdesk_asset_units WHERE id = $1 AND is_active', [input.branch_id]);
  if (!branch.rows[0]) invalid('La sucursal no existe o está inactiva.');
  const ids = input.rows.map((row) => row.employee_id);
  const people = await db.query<{ id: number }>('SELECT id::int AS id FROM public.employees WHERE id = ANY($1::bigint[]) AND is_active', [ids]);
  if (people.rows.length !== ids.length) invalid('Alguna persona ya no está activa. Actualiza la lista.');

  const punches = expandContingencyRows(input).map((punch) => ({ ...punch, at: localPunchInstant(punch.date, punch.time, timeZone).toISOString() }));
  const columns = [punches.map((punch) => punch.employeeId), punches.map((punch) => punch.type), punches.map((punch) => punch.at)];
  // Evita capturar dos veces la misma hoja: serializa por dia y sucursal antes de buscar repetidas.
  await db.query("SELECT pg_advisory_xact_lock(7104, hashtext($1))", [`${input.branch_id}:${input.work_date}`]);
  const repeated = await db.query<{ full_name: string }>(
    `SELECT DISTINCT e.full_name
       FROM UNNEST($1::bigint[], $2::text[], $3::timestamptz[]) AS v(employee_id, punch_type, punched_at)
       JOIN attendance.punches p ON p.employee_id = v.employee_id AND p.punched_at = v.punched_at
            AND p.source = 'contingency' AND p.punch_type = v.punch_type
       JOIN public.employees e ON e.id = v.employee_id ORDER BY e.full_name LIMIT 3`,
    columns,
  );
  if (repeated.rows.length > 0) conflict(`Estas horas ya se capturaron: ${repeated.rows.map((row) => row.full_name).join(', ')}.`);

  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO attendance.contingencies (branch_id, work_date, reason, file_path, original_file_name, mime_type, size_bytes, sha256, created_by_user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [input.branch_id, input.work_date, input.reason, file.path, file.originalname.slice(0, 200), file.mimetype, file.size, sha256, userId],
  );
  const id = Number(rows[0]!.id);
  await db.query(
    `INSERT INTO attendance.punches (employee_id, source, branch_id, punch_type, punched_at, verification_method, manual_justification, registered_by_user_id, contingency_id)
     SELECT v.employee_id, 'contingency', $4, v.punch_type, v.punched_at, 'manual', $5, $6, $7
       FROM UNNEST($1::bigint[], $2::text[], $3::timestamptz[]) AS v(employee_id, punch_type, punched_at)`,
    [...columns, input.branch_id, input.reason, userId, id],
  );
  await insertAuditEvent(db, {
    user_id: userId,
    action: 'attendance_contingency_captured',
    module_code: 'ATTENDANCE',
    entity_type: 'attendance_contingency',
    entity_id: id,
    metadata: { branch_id: input.branch_id, work_date: input.work_date, reason: input.reason, employee_ids: ids, punches: punches.length, sha256 },
  });
  return { id, punches: punches.length };
};

/** `client`: transaccion ajena (pruebas). */
export const captureContingency = async (input: ContingencyInput, file: ContingencyFile, userId: string, client?: Queryable): Promise<ContingencyResult> => {
  const settings = await getAttendanceSettings();
  const today = todayInZone(settings.timezone);
  if (input.work_date > today) invalid('La fecha no puede ser futura.');
  const sha256 = createHash('sha256').update(await readFile(file.path)).digest('hex');
  const run = (db: Queryable) => saveContingency(db, input, file, sha256, userId, settings.timezone);
  const saved = client ? await run(client) : await withTransaction(run);

  // El dia anterior por el corte de turnos nocturnos; hoy lo calcula el proceso nocturno.
  const yesterday = addDays(today, -1);
  const to = input.work_date < yesterday ? addDays(input.work_date, 1) : yesterday;
  const recalculated = await recalculateRange(
    { from: addDays(input.work_date, -1), to, employeeIds: input.rows.map((row) => row.employee_id), origin: { cause: 'punch', userId, note: `Contingencia: ${input.reason}` } },
    { settings, ...(client ? { client } : {}) },
  ).then(
    () => true,
    (error) => {
      console.error(`[attendance] recalculo tras la contingencia ${saved.id}:`, error);
      return false;
    },
  );
  return { ...saved, people: input.rows.length, recalculated };
};

/** Hoja firmada de una captura. */
export const getContingencyFile = async (id: number): Promise<{ absolutePath: string; mimeType: string; fileName: string }> => {
  const { rows } = await pool.query<{ file_path: string; mime_type: string; original_file_name: string }>(
    'SELECT file_path, mime_type, original_file_name FROM attendance.contingencies WHERE id = $1',
    [id],
  );
  const row = rows[0];
  const absolutePath = row ? path.resolve(row.file_path) : null;
  if (!row || !absolutePath || !existsSync(absolutePath)) return notFound('La hoja no está disponible.');
  return { absolutePath, mimeType: row.mime_type, fileName: row.original_file_name };
};

export interface ContingencyRoster {
  branch: string;
  people: Array<{ id: number; full_name: string; number: string | null }>;
}

/** Personas habilitadas de la sucursal, para la hoja impresa y la captura. */
export const getContingencyRoster = async (branchId: number): Promise<ContingencyRoster> => {
  const [branch, people] = await Promise.all([
    pool.query<{ name: string }>('SELECT name FROM public.helpdesk_asset_units WHERE id = $1', [branchId]),
    pool.query<{ id: number; full_name: string; number: string | null }>(
      `SELECT e.id::int AS id, e.full_name, p.device_employee_number AS number
         FROM public.employees e JOIN attendance.employee_profiles p ON p.employee_id = e.id
        WHERE e.is_active AND p.is_enabled
          AND (e.branch_id = $1 OR EXISTS (SELECT 1 FROM attendance.employee_device_branches r
                                            WHERE r.employee_id = e.id AND r.branch_id = $1 AND r.is_extra))
        ORDER BY e.full_name`,
      [branchId],
    ),
  ]);
  return { branch: branch.rows[0]?.name ?? notFound('Sucursal no encontrada.'), people: people.rows };
};
