import fs from 'node:fs';
import path from 'node:path';
import pool from '../../config/db';
import type { AcceptClarificationInput, CreateClarificationInput, ListClarificationsQuery } from '../../schemas/attendance/clarifications.schema';
import { buildPaginatedResult, resolvePagination } from '../../utils/pagination';
import { withTransaction, type Queryable } from '../../utils/transaction';
import { insertAuditEvent } from '../audit.service';
import { sendEmailNotification } from '../notification.service';
import { conflict, invalid, notFound } from './attendance-errors';
import { getAttendanceSettings } from './attendance-settings.service';
import { getDayDetail, type DayDetail } from './day-detail.service';
import { recalculateRange } from './day-recalculation.service';
import { clarificationDeadline, daysUntilDeadline, DEADLINE_LOOKAHEAD_DAYS } from './engine/clarifications';
import { addDays, type DateString } from './engine/time';
import { assertUploadedFilesAreValid } from './incident-attachments.service';
import { applyIncidentEffects, createIncidentTx } from './incidents.service';
import { insertManualPunch, localPunchInstant } from './punches.service';
import { todayInZone } from './timezone';

/**
 * Aclaraciones del colaborador sobre un dia ya cerrado. La solicitud no cambia;
 * RH la responde una vez. Aceptarla crea checadas manuales o una incidencia,
 * nunca modifica las originales.
 */

export type ClarificationStatus = 'pending' | 'accepted' | 'rejected';

export interface ClarificationView {
  id: number;
  employee: { id: number; full_name: string; branch_name: string | null };
  work_date: string;
  kind: string;
  requested_in: string | null;
  requested_out: string | null;
  comment: string;
  deadline: string;
  file_name: string | null;
  status: ClarificationStatus;
  response: string | null;
  resolved_by_name: string | null;
  resolved_at: string | null;
  incident_name: string | null;
  punches_created: number;
  created_at: string;
}

interface Row extends Omit<ClarificationView, 'employee' | 'resolved_at' | 'created_at'> {
  employee_id: number;
  full_name: string;
  branch_name: string | null;
  resolved_at: Date | null;
  created_at: Date;
}

const SELECT = `
  SELECT c.id::int AS id, c.employee_id::int AS employee_id, e.full_name, b.name AS branch_name, c.work_date::text AS work_date, c.kind,
         to_char(c.requested_in, 'HH24:MI') AS requested_in, to_char(c.requested_out, 'HH24:MI') AS requested_out, c.comment,
         c.deadline::text AS deadline, c.original_file_name AS file_name, c.status, c.response, u.full_name AS resolved_by_name, c.resolved_at,
         t.name AS incident_name, CARDINALITY(c.punch_ids)::int AS punches_created, c.created_at
    FROM attendance.clarifications c
    JOIN public.employees e ON e.id = c.employee_id
    LEFT JOIN public.helpdesk_asset_units b ON b.id = e.branch_id
    LEFT JOIN public.users u ON u.id = c.resolved_by_user_id
    LEFT JOIN attendance.incidents i ON i.id = c.incident_id
    LEFT JOIN attendance.incident_types t ON t.id = i.incident_type_id`;

const toView = ({ employee_id, full_name, branch_name, ...row }: Row): ClarificationView => ({
  ...row,
  employee: { id: employee_id, full_name, branch_name },
  resolved_at: row.resolved_at?.toISOString() ?? null,
  created_at: row.created_at.toISOString(),
});

// ----------------------------------------------------------------------------- Plazo

export interface DayDeadline {
  deadline: DateString;
  /** null = el plazo ya vencio. */
  days_left: number | null;
}

/** Calcula los plazos de varias fechas con una sola lectura de festivos. */
export const loadDeadlines = async (from: DateString, to: DateString, today: DateString, db: Queryable = pool): Promise<(date: DateString) => DayDeadline> => {
  const settings = await getAttendanceSettings();
  const last = to > today ? to : today;
  const { rows } = await db.query<{ day: string }>(
    'SELECT holiday_date::text AS day FROM attendance.holidays WHERE is_active AND holiday_date BETWEEN $1::date AND $2::date',
    [from, addDays(last, DEADLINE_LOOKAHEAD_DAYS)],
  );
  const holidays = new Set(rows.map((row) => row.day));
  return (date) => {
    const deadline = clarificationDeadline(date, settings, holidays);
    return { deadline, days_left: daysUntilDeadline(today, deadline, settings, holidays) };
  };
};

// ----------------------------------------------------------------------------- Consulta

export const listOwnClarifications = async (employeeId: number, db: Queryable = pool): Promise<ClarificationView[]> => {
  const { rows } = await db.query<Row>(`${SELECT} WHERE c.employee_id = $1 ORDER BY c.created_at DESC LIMIT 100`, [employeeId]);
  return rows.map(toView);
};

export const listClarifications = async (query: ListClarificationsQuery, db: Queryable = pool) => {
  const { page, limit, offset } = resolvePagination(query, { defaultLimit: 30, maxLimit: 100 });
  const { rows } = await db.query<Row>(
    `${SELECT} WHERE ($1::text IS NULL OR c.status = $1)
      ORDER BY (c.status = 'pending') DESC, CASE WHEN c.status = 'pending' THEN c.created_at END, c.created_at DESC, c.id DESC LIMIT $2 OFFSET $3`,
    [query.status ?? null, limit, offset],
  );
  const counts = await db.query<{ total: number; pending: number }>(
    `SELECT COUNT(*) FILTER (WHERE $1::text IS NULL OR status = $1)::int AS total, COUNT(*) FILTER (WHERE status = 'pending')::int AS pending
       FROM attendance.clarifications`,
    [query.status ?? null],
  );
  return { ...buildPaginatedResult(rows.map(toView), counts.rows[0]?.total, page, limit), pending: counts.rows[0]?.pending ?? 0 };
};

export const countPendingClarifications = async (): Promise<number> => {
  const { rows } = await pool.query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM attendance.clarifications WHERE status = 'pending'`);
  return rows[0]?.total ?? 0;
};

const getView = async (id: number, db: Queryable = pool): Promise<ClarificationView> => {
  const { rows } = await db.query<Row>(`${SELECT} WHERE c.id = $1`, [id]);
  return rows[0] ? toView(rows[0]) : notFound('Aclaración no encontrada.');
};

export interface ClarificationDetail {
  clarification: ClarificationView;
  day: DayDetail;
  /** Checadas que corregirian el dia segun lo solicitado; RH puede ajustarlas. */
  suggested_punches: Array<{ punch_type: 'in' | 'out'; date: string; time: string }>;
}

export const getClarificationDetail = async (id: number, db: Queryable = pool): Promise<ClarificationDetail> => {
  const clarification = await getView(id, db);
  const day = await getDayDetail(clarification.employee.id, clarification.work_date, db);
  const start = clarification.requested_in ?? day.result?.expected_start_time ?? null;
  const suggested: ClarificationDetail['suggested_punches'] = [];
  if (clarification.requested_in) suggested.push({ punch_type: 'in', date: clarification.work_date, time: clarification.requested_in });
  if (clarification.requested_out) {
    // Una salida anterior a la entrada es del dia siguiente (turno nocturno).
    const nextDay = start !== null && clarification.requested_out <= start;
    suggested.push({ punch_type: 'out', date: nextDay ? addDays(clarification.work_date, 1) : clarification.work_date, time: clarification.requested_out });
  }
  return { clarification, day, suggested_punches: suggested };
};

/** Archivo adjunto; con `employeeId`, solo si es de esa persona. */
export const getClarificationFile = async (id: number, employeeId: number | null) => {
  const { rows } = await pool.query<{ file_path: string | null; mime_type: string | null; original_file_name: string | null }>(
    'SELECT file_path, mime_type, original_file_name FROM attendance.clarifications WHERE id = $1 AND ($2::bigint IS NULL OR employee_id = $2)',
    [id, employeeId],
  );
  const row = rows[0];
  const absolutePath = row?.file_path ? path.resolve(row.file_path) : null;
  if (!row || !absolutePath || !fs.existsSync(absolutePath)) return notFound('El archivo no está disponible.');
  return { absolutePath, mimeType: row.mime_type ?? 'application/octet-stream', fileName: row.original_file_name ?? `aclaracion-${id}` };
};

// ----------------------------------------------------------------------------- Solicitud

interface Actor {
  userId: string;
  ip: string | null;
}

const runIn = <T>(db: Queryable | undefined, fn: (client: Queryable) => Promise<T>): Promise<T> => (db ? fn(db) : withTransaction(fn));

export const createClarification = async (
  employeeId: number,
  input: CreateClarificationInput,
  file: Express.Multer.File | undefined,
  actor: Actor,
  db?: Queryable,
): Promise<ClarificationView> => {
  if (file) assertUploadedFilesAreValid([file]);
  const settings = await getAttendanceSettings();
  const today = todayInZone(settings.timezone);
  if (input.work_date >= today) invalid('Solo se aclaran días ya cerrados (hasta ayer).');
  return runIn(db, async (client) => {
    const profile = await client.query('SELECT 1 FROM attendance.employee_profiles WHERE employee_id = $1 AND is_enabled', [employeeId]);
    if (profile.rows.length === 0) return conflict('Tu control de asistencia no está activo. Consulta a Recursos Humanos.');
    const { deadline, days_left } = (await loadDeadlines(input.work_date, input.work_date, today, client))(input.work_date);
    if (days_left === null) return conflict(`El plazo para aclarar ese día venció el ${deadline.split('-').reverse().join('/')}.`);

    // Serializa los envios de la misma persona: solo una solicitud pendiente por dia.
    await client.query('SELECT pg_advisory_xact_lock(7105, $1::int)', [employeeId]);
    const open = await client.query(
      `SELECT 1 FROM attendance.clarifications WHERE employee_id = $1 AND work_date = $2::date AND status = 'pending'`,
      [employeeId, input.work_date],
    );
    if (open.rows.length > 0) return conflict('Ya tienes una aclaración en revisión para ese día.');

    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO attendance.clarifications
         (employee_id, work_date, kind, requested_in, requested_out, comment, deadline, file_path, original_file_name, mime_type, size_bytes, created_by_user_id)
       VALUES ($1, $2::date, $3, $4::time, $5::time, $6, $7::date, $8, $9, $10, $11, $12) RETURNING id::text`,
      [
        employeeId, input.work_date, input.kind, input.requested_in ?? null, input.requested_out ?? null, input.comment, deadline,
        file?.path ?? null, file?.originalname.slice(0, 200) ?? null, file?.mimetype ?? null, file?.size ?? null, actor.userId,
      ],
    );
    const id = Number(rows[0]?.id);
    await insertAuditEvent(client, {
      user_id: actor.userId, action: 'attendance_clarification_requested', ip_address: actor.ip, module_code: 'ATTENDANCE',
      entity_type: 'attendance_clarification', entity_id: id, employee_id: employeeId, metadata: { work_date: input.work_date, kind: input.kind },
    });
    return getView(id, client);
  });
};

// ----------------------------------------------------------------------------- Respuesta de RH

interface PendingRow {
  employee_id: number;
  work_date: string;
  comment: string;
  status: ClarificationStatus;
  file_path: string | null;
  original_file_name: string | null;
  mime_type: string | null;
  size_bytes: number | null;
}

const lockPending = async (client: Queryable, id: number): Promise<PendingRow> => {
  const { rows } = await client.query<PendingRow>(
    `SELECT employee_id::int AS employee_id, work_date::text AS work_date, comment, status, file_path, original_file_name, mime_type, size_bytes
       FROM attendance.clarifications WHERE id = $1 FOR UPDATE`,
    [id],
  );
  const row = rows[0];
  if (!row) return notFound('Aclaración no encontrada.');
  return row.status === 'pending' ? row : conflict('Esta aclaración ya fue respondida.');
};

const resolve = async (
  client: Queryable,
  id: number,
  row: PendingRow,
  actor: Actor,
  outcome: { status: 'accepted' | 'rejected'; response: string | null; punchIds?: number[]; incidentId?: number | null },
): Promise<void> => {
  await client.query(
    `UPDATE attendance.clarifications
        SET status = $2, response = $3, punch_ids = $4::bigint[], incident_id = $5, resolved_by_user_id = $6, resolved_at = NOW()
      WHERE id = $1`,
    [id, outcome.status, outcome.response, outcome.punchIds ?? [], outcome.incidentId ?? null, actor.userId],
  );
  await insertAuditEvent(client, {
    user_id: actor.userId, action: `attendance_clarification_${outcome.status}`, ip_address: actor.ip, module_code: 'ATTENDANCE',
    entity_type: 'attendance_clarification', entity_id: id, employee_id: row.employee_id,
    metadata: { work_date: row.work_date, response: outcome.response, punch_ids: outcome.punchIds ?? [], incident_id: outcome.incidentId ?? null },
  });
};

/** Correo al colaborador con la respuesta; nunca lanza. */
const notifyResolution = async (id: number): Promise<void> => {
  try {
    const view = await getView(id);
    const { rows } = await pool.query<{ email: string | null }>('SELECT email FROM public.employees WHERE id = $1', [view.employee.id]);
    const email = rows[0]?.email;
    if (!email) return;
    const verdict = view.status === 'accepted' ? 'aceptada' : 'rechazada';
    const date = view.work_date.split('-').reverse().join('/');
    await sendEmailNotification(
      email,
      `Aclaración de asistencia ${verdict}: ${date}`,
      `Hola ${view.employee.full_name},\n\nTu aclaración del ${date} fue ${verdict}.${view.response ? `\n\nRespuesta: ${view.response}` : ''}\n\nConsulta el detalle en SafeDoc, en Mi asistencia.\n\nRecursos Humanos.`,
      'attendance_clarification_resolved',
    );
  } catch (error) {
    console.error('[attendance] aviso de aclaracion:', error);
  }
};

export const acceptClarification = async (
  id: number,
  input: AcceptClarificationInput,
  actor: Actor,
  db?: Queryable,
): Promise<{ clarification: ClarificationView; warnings: string[] }> => {
  const settings = await getAttendanceSettings();
  const outcome = await runIn(db, async (client) => {
    const row = await lockPending(client, id);
    const note = `Aclaración ${id}: ${row.comment}`.slice(0, 500);
    const punchIds: number[] = [];
    for (const punch of input.punches) {
      if (punch.date !== row.work_date && punch.date !== addDays(row.work_date, 1)) invalid('La checada debe ser de ese día o, si el turno es nocturno, del siguiente.');
      const punchedAt = localPunchInstant(punch.date, punch.time, settings.timezone);
      punchIds.push(
        await insertManualPunch(
          client,
          { employeeId: row.employee_id, punchType: punch.punch_type, punchedAt, justification: note, userId: actor.userId },
          { work_date: row.work_date, time: punch.time, punch_type: punch.punch_type, clarification_id: id },
        ),
      );
    }
    let incident: Awaited<ReturnType<typeof createIncidentTx>> | null = null;
    if (input.incident) {
      // El archivo que adjunto el colaborador sirve de comprobante de la incidencia.
      const files = row.file_path
        ? [{ path: row.file_path, originalname: row.original_file_name, mimetype: row.mime_type, size: row.size_bytes } as Express.Multer.File]
        : [];
      incident = await createIncidentTx(
        client,
        {
          employeeId: row.employee_id, incidentTypeId: input.incident.incident_type_id, startDate: row.work_date, hours: input.incident.hours,
          reason: note, authorize: true, authorizationNotes: input.response, days: 1,
        },
        files,
        actor.userId,
        { ip: actor.ip },
      );
    }
    await resolve(client, id, row, actor, { status: 'accepted', response: input.response || null, punchIds, incidentId: incident?.id ?? null });
    return { row, incident, note };
  });

  const { row, incident, note } = outcome;
  if (incident && !db) {
    await applyIncidentEffects({
      employeeId: row.employee_id, startDate: row.work_date, endDate: incident.endDate, deductsVacation: incident.deductsVacation, userId: actor.userId, note,
    });
  } else {
    const yesterday = addDays(todayInZone(settings.timezone), -1);
    const next = addDays(row.work_date, 1);
    await recalculateRange(
      {
        from: addDays(row.work_date, -1),
        to: next < yesterday ? next : yesterday,
        employeeIds: [row.employee_id],
        origin: { cause: incident ? 'incident' : 'punch', userId: actor.userId, note },
      },
      { settings, ...(db ? { client: db } : {}) },
    );
  }
  if (!db) await notifyResolution(id);
  return { clarification: await getView(id, db), warnings: incident?.warnings ?? [] };
};

export const rejectClarification = async (id: number, response: string, actor: Actor, db?: Queryable): Promise<ClarificationView> => {
  await runIn(db, async (client) => resolve(client, id, await lockPending(client, id), actor, { status: 'rejected', response }));
  if (!db) await notifyResolution(id);
  return getView(id, db);
};
