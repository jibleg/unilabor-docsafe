import cron from 'node-cron';
import pool from '../../config/db';
import { monthToDate } from '../analytical/analytical-shared';
import { CAPTURE_TIMEZONE } from '../analytical/capture-window.rules';
import { todayInZone } from '../attendance/timezone';
import { sendEmailNotification } from '../notification.service';
import { loadBase, loadResults } from './capture.service';
import { captureReminderMail, isOnlyProgress, periodsDueSoon, type ReminderItem } from './reminder.rules';

/**
 * Recordatorio diario (08:00, hora del centro): 3 días antes de vencer el plazo,
 * un solo correo por responsable con los indicadores que le faltan. Cada uno se
 * avisa una vez; si el servidor no corrió ese día, sale al siguiente.
 *
 * Env:
 *   QUALITY_INDICATOR_REMINDER_ENABLED=false -> deshabilita
 *   QUALITY_INDICATOR_REMINDER_CRON          -> expresión cron (default '0 8 * * *')
 */

const TEMPLATE = 'quality_indicator_reminder';

interface Recipient {
  user_id: string;
  full_name: string;
  email: string;
}

/** Indicadores por vencer sin dato final, de todas las unidades. */
const loadPending = async (now: Date): Promise<Array<Omit<ReminderItem, 'branch_name'>>> => {
  const due = (await loadBase({})).flatMap((base) => periodsDueSoon(base, now).map((item) => ({ base, ...item })));
  if (!due.length) return [];
  const periods = due.map((item) => item.period).sort();
  const year = Number(periods[periods.length - 1]!.slice(0, 4));
  const results = await loadResults([...new Set(due.map(({ base }) => base.branch_indicator_id))], periods[0]!, `${year + 1}-01`);
  return due.flatMap(({ base, period, due_date }) => {
    const stored = results.get(`${base.branch_indicator_id}|${period}`);
    const only_progress = stored !== undefined && isOnlyProgress(base, period, stored.updated_at);
    if (stored && !only_progress) return [];
    const { branch_indicator_id, number, name, frequency } = base;
    return [{ branch_indicator_id, number, name, frequency, period, due_date, only_progress }];
  });
};

/** Responsables vigentes con cuenta activa, en unidades activas. */
const loadRecipients = async (ids: number[]) => {
  const { rows } = await pool.query<Recipient & { branch_indicator_id: number; branch_name: string }>(
    `SELECT rs.branch_indicator_id::int AS branch_indicator_id, un.name AS branch_name, u.id AS user_id, u.full_name, u.email
       FROM quality_indicators.responsibles rs
       JOIN public.users u ON u.id = rs.user_id AND u.is_active AND u.email IS NOT NULL
       JOIN quality_indicators.branch_indicators bi ON bi.id = rs.branch_indicator_id
       JOIN public.helpdesk_asset_units un ON un.id = bi.branch_id AND un.is_active
      WHERE rs.revoked_at IS NULL AND rs.branch_indicator_id = ANY($1::bigint[])
      ORDER BY u.full_name`,
    [ids],
  );
  return rows;
};

/** Reclama los avisos antes de enviar: omite los ya enviados y los intentados hoy. */
const claim = async (recipient: Recipient, items: ReminderItem[], today: string) => {
  const { rows } = await pool.query<{ id: string; branch_indicator_id: number; period: string }>(
    `INSERT INTO quality_indicators.reminder_log AS l (branch_indicator_id, period_start, due_date, user_id, email, last_attempt_on)
     SELECT x.id, x.period, x.due, $4, $5, $6::date
       FROM unnest($1::bigint[], $2::date[], $3::date[]) AS x(id, period, due)
     ON CONFLICT (branch_indicator_id, period_start, due_date, user_id) DO UPDATE
        SET last_attempt_on = EXCLUDED.last_attempt_on, email = EXCLUDED.email
      WHERE NOT l.sent AND l.last_attempt_on < EXCLUDED.last_attempt_on
     RETURNING l.id, l.branch_indicator_id::int AS branch_indicator_id, to_char(l.period_start, 'YYYY-MM') AS period`,
    [
      items.map((item) => item.branch_indicator_id),
      items.map((item) => monthToDate(item.period)),
      items.map((item) => item.due_date),
      recipient.user_id,
      recipient.email,
      today,
    ],
  );
  const keys = new Set(rows.map((row) => `${row.branch_indicator_id}|${row.period}`));
  return { ids: rows.map((row) => row.id), items: items.filter((item) => keys.has(`${item.branch_indicator_id}|${item.period}`)) };
};

/** Envía los recordatorios del día. Devuelve cuántas personas lo recibieron. */
export const processIndicatorReminders = async (now = new Date()): Promise<number> => {
  const pending = await loadPending(now);
  if (!pending.length) return 0;
  const byUser = new Map<string, { recipient: Recipient; items: ReminderItem[] }>();
  for (const row of await loadRecipients([...new Set(pending.map((item) => item.branch_indicator_id))])) {
    const entry = byUser.get(row.user_id) ?? { recipient: row, items: [] };
    entry.items.push(
      ...pending.filter((item) => item.branch_indicator_id === row.branch_indicator_id).map((item) => ({ ...item, branch_name: row.branch_name })),
    );
    byUser.set(row.user_id, entry);
  }
  const today = todayInZone(CAPTURE_TIMEZONE, now);
  let notified = 0;
  for (const { recipient, items } of byUser.values()) {
    // Un fallo con una persona no deja sin aviso a las demás.
    try {
      const claimed = await claim(recipient, items, today);
      if (!claimed.items.length) continue;
      const message = captureReminderMail(recipient.full_name, claimed.items);
      if (!(await sendEmailNotification(recipient.email, message.subject, message.body, TEMPLATE))) continue;
      await pool.query('UPDATE quality_indicators.reminder_log SET sent = TRUE WHERE id = ANY($1::bigint[])', [claimed.ids]);
      notified += 1;
    } catch (error) {
      console.error(`Error en el recordatorio de indicadores (usuario ${recipient.user_id}):`, error);
    }
  }
  return notified;
};

let scheduledTask: ReturnType<typeof cron.schedule> | null = null;

/** Arranque defensivo: una falla al programar el cron no tumba la API. */
export const startIndicatorReminderScheduler = (): void => {
  if (process.env.QUALITY_INDICATOR_REMINDER_ENABLED === 'false') {
    console.log('Scheduler de recordatorios de indicadores deshabilitado (QUALITY_INDICATOR_REMINDER_ENABLED=false).');
    return;
  }
  if (scheduledTask) return;
  const expression = process.env.QUALITY_INDICATOR_REMINDER_CRON || '0 8 * * *';
  try {
    scheduledTask = cron.schedule(
      expression,
      () => {
        void processIndicatorReminders().catch((error) => console.error('Error en el ciclo de recordatorios de indicadores:', error));
      },
      { timezone: CAPTURE_TIMEZONE },
    );
    console.log(`Scheduler de recordatorios de indicadores activo (cron "${expression}").`);
  } catch (error) {
    console.error('No se pudo iniciar el scheduler de indicadores; la API continúa sin él:', error);
  }
};
