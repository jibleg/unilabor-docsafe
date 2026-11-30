import pool from '../../../config/db';
import type { Queryable } from '../../../utils/transaction';
import { sendGenericNotification } from '../../notification.service';

/**
 * Avisos de vacaciones al colaborador dentro de la aplicacion (Mis vacaciones).
 * La primera vez que la aplicacion se lo muestra queda `delivered_at`: en una
 * asignacion directa de RH esa entrega es la aceptacion del colaborador. Ademas
 * se intenta un correo (best-effort).
 */

export type NoticeKind =
  | 'window_opened'
  | 'window_reminder'
  | 'request_received'
  | 'request_resolved'
  | 'change_resolved'
  | 'authority_move'
  | 'direct_assignment'
  | 'collective_applied'
  | 'calendar_published';

export interface NoticeInput {
  employeeId: number;
  kind: NoticeKind;
  title: string;
  body: string;
  requestId?: number | null;
  semesterId?: number | null;
}

export interface NoticeView {
  id: number;
  kind: NoticeKind;
  title: string;
  body: string;
  request_id: number | null;
  created_at: string;
  delivered_at: string | null;
  read_at: string | null;
}

export const createNotice = async (input: NoticeInput, db: Queryable = pool): Promise<number> => {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO attendance.vacation_notices (employee_id, request_id, semester_id, kind, title, body)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id::text`,
    [input.employeeId, input.requestId ?? null, input.semesterId ?? null, input.kind, input.title, input.body],
  );
  return Number(rows[0]?.id);
};

/** Correo del aviso; nunca lanza. Marca email_sent_at si salio. */
export const emailNotice = async (noticeId: number): Promise<void> => {
  try {
    const { rows } = await pool.query<{ email: string | null; full_name: string; title: string; body: string }>(
      `SELECT e.email, e.full_name, n.title, n.body
         FROM attendance.vacation_notices n JOIN public.employees e ON e.id = n.employee_id
        WHERE n.id = $1`,
      [noticeId],
    );
    const info = rows[0];
    if (!info?.email) return;
    const result = await sendGenericNotification(
      { email: info.email, phone: null },
      info.title,
      `Hola ${info.full_name},\n\n${info.body}\n\nConsulta el detalle en SafeDoc, en Mis vacaciones.\n\nRecursos Humanos.`,
      '',
      'attendance_vacation_notice',
    );
    if (result.emailSent) await pool.query('UPDATE attendance.vacation_notices SET email_sent_at = NOW() WHERE id = $1', [noticeId]);
  } catch (error) {
    console.error('[vacaciones] correo del aviso:', error);
  }
};

/** Crea el aviso y manda el correo sin bloquear la peticion. */
export const notify = async (input: NoticeInput): Promise<void> => {
  try {
    const id = await createNotice(input);
    void emailNotice(id);
  } catch (error) {
    console.error('[vacaciones] aviso al colaborador:', error);
  }
};

/** Avisos a muchos colaboradores (p. ej. apertura de ventana); los correos salen en segundo plano, uno por uno. */
export const notifyMany = async (inputs: NoticeInput[]): Promise<number> => {
  const ids: number[] = [];
  for (const input of inputs) ids.push(await createNotice(input));
  void (async () => {
    for (const id of ids) await emailNotice(id);
  })();
  return ids.length;
};

/**
 * Avisos del colaborador. Al listarlos se marcan entregados (la aplicacion se los
 * mostro): es la evidencia de aceptacion de una asignacion directa.
 */
export const listMyNotices = async (employeeId: number, limit = 30): Promise<NoticeView[]> => {
  await pool.query(
    'UPDATE attendance.vacation_notices SET delivered_at = NOW() WHERE employee_id = $1 AND delivered_at IS NULL',
    [employeeId],
  );
  const { rows } = await pool.query<{
    id: string; kind: NoticeKind; title: string; body: string; request_id: string | null;
    created_at: Date; delivered_at: Date | null; read_at: Date | null;
  }>(
    `SELECT id::text, kind, title, body, request_id::text, created_at, delivered_at, read_at
       FROM attendance.vacation_notices WHERE employee_id = $1
      ORDER BY created_at DESC, id DESC LIMIT $2`,
    [employeeId, limit],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    kind: row.kind,
    title: row.title,
    body: row.body,
    request_id: row.request_id === null ? null : Number(row.request_id),
    created_at: row.created_at.toISOString(),
    delivered_at: row.delivered_at ? row.delivered_at.toISOString() : null,
    read_at: row.read_at ? row.read_at.toISOString() : null,
  }));
};

export const markMyNoticesRead = async (employeeId: number): Promise<number> => {
  const { rowCount } = await pool.query(
    'UPDATE attendance.vacation_notices SET read_at = NOW(), delivered_at = COALESCE(delivered_at, NOW()) WHERE employee_id = $1 AND read_at IS NULL',
    [employeeId],
  );
  return rowCount ?? 0;
};

export const countMyUnreadNotices = async (employeeId: number): Promise<number> => {
  const { rows } = await pool.query<{ count: string }>(
    'SELECT COUNT(*) FROM attendance.vacation_notices WHERE employee_id = $1 AND read_at IS NULL',
    [employeeId],
  );
  return Number(rows[0]?.count ?? 0);
};
