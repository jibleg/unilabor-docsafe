import cron from 'node-cron';
import pool from '../../config/db';
import { sendEmailNotification } from '../notification.service';
import { SLOT_SPEC, type ClosureSlot } from './ana-reg-053.format';
import { FOLLOWUP_REVIEW } from './module-access';
import { shiftMonth } from './analytical-shared';
import {
  captureDueMail,
  digestIsEmpty,
  weeklyDigestMail,
  type CaptureDueRef,
  type ClosureMailRef,
  type DigestInput,
  type FollowupMailRef,
  type MailMessage,
} from './notify-messages';
import { analystsOf, usersWithModulePermission, type Recipient } from './notify.service';

/**
 * Recordatorios programados del modulo (node-cron, en proceso, diario 08:00):
 *  - Captura pendiente: a partir del dia ANALYTICAL_CAPTURE_REMINDER_DAY (5 por
 *    defecto) avisa UNA vez al quimico los analitos asignados con niveles del mes
 *    anterior sin capturar.
 *  - Resumen semanal (lunes): seguimientos por llenar (quimico), por revisar
 *    (revisor) y registros que esperan su firma.
 * Idempotente: cada envio reclama antes su fila en analytical.reminder_log.
 *
 * Env:
 *   ANALYTICAL_REMINDER_ENABLED=false     -> deshabilita
 *   ANALYTICAL_REMINDER_CRON              -> expresion cron (default '0 8 * * *')
 *   ANALYTICAL_CAPTURE_REMINDER_DAY       -> dia del mes desde el que se avisa (default 5)
 *   ANALYTICAL_DIGEST_WEEKDAY             -> dia del resumen, 0 = domingo (default 1, lunes)
 */

const TEMPLATE = 'analytical_reminder';
const DEFAULT_CAPTURE_DAY = 5;
const DEFAULT_DIGEST_WEEKDAY = 1;

const envInt = (name: string, fallback: number, min: number, max: number) => {
  const raw = Number(process.env[name]);
  return Number.isInteger(raw) && raw >= min && raw <= max ? raw : fallback;
};

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Mes (AAAA-MM) cuya captura se recuerda hoy, o null si aun no es el dia. */
export const captureReminderMonth = (today: Date, fromDay: number): string | null =>
  today.getDate() < fromDay ? null : shiftMonth(`${today.getFullYear()}-${pad(today.getMonth() + 1)}`, -1);

/** Clave del resumen semanal (la fecha de hoy) o null si hoy no toca. */
export const digestKey = (today: Date, weekday: number): string | null => (today.getDay() === weekday ? isoDate(today) : null);

/** Reclama el envio (kind, periodo, usuario); false si ya se habia enviado. */
const claim = async (kind: 'CAPTURE_DUE' | 'WEEKLY_DIGEST', periodKey: string, recipient: Recipient) => {
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO analytical.reminder_log (kind, period_key, user_id, email) VALUES ($1, $2, $3, $4)
     ON CONFLICT (kind, period_key, user_id) DO NOTHING RETURNING id::int AS id`,
    [kind, periodKey, recipient.user_id, recipient.email],
  );
  return rows[0]?.id ?? null;
};

const deliver = async (kind: 'CAPTURE_DUE' | 'WEEKLY_DIGEST', periodKey: string, recipient: Recipient, message: MailMessage) => {
  const logId = await claim(kind, periodKey, recipient);
  if (!logId) return false;
  const sent = await sendEmailNotification(recipient.email, message.subject, message.body, TEMPLATE);
  if (sent) await pool.query('UPDATE analytical.reminder_log SET sent = TRUE WHERE id = $1', [logId]);
  return sent;
};

// Captura pendiente -------------------------------------------------------------

interface CaptureDueRow extends CaptureDueRef, Recipient {}

/** Recordatorio de captura del mes anterior. Devuelve cuantos quimicos se avisaron. */
export const processCaptureReminders = async (today = new Date()): Promise<number> => {
  const month = captureReminderMonth(today, envInt('ANALYTICAL_CAPTURE_REMINDER_DAY', DEFAULT_CAPTURE_DAY, 1, 28));
  if (!month) return 0;
  // Solo analitos que ya tenian limite vigente ese mes (sin limite no se puede capturar).
  const { rows } = await pool.query<CaptureDueRow>(
    `SELECT u.id AS user_id, u.full_name, u.email, a.name AS analyte_name, un.name AS branch_name,
            a.level_count::int AS level_count,
            (SELECT COUNT(*)::int FROM analytical.level_results r
              WHERE r.branch_analyte_id = ba.id AND r.period_month = $1::date) AS captured
       FROM analytical.branch_analyte_analysts aa
       JOIN public.users u ON u.id = aa.user_id AND u.is_active
       JOIN analytical.branch_analytes ba ON ba.id = aa.branch_analyte_id AND ba.is_active
       JOIN analytical.analytes a ON a.id = ba.analyte_id AND a.is_active
       JOIN public.helpdesk_asset_units un ON un.id = ba.branch_id
      WHERE aa.revoked_at IS NULL
        AND EXISTS (SELECT 1 FROM analytical.branch_analyte_limits l
                     WHERE l.branch_analyte_id = ba.id AND l.valid_from <= $1::date)
        -- Un mes registrado sin datos (justificado) ya no se recuerda.
        AND NOT EXISTS (SELECT 1 FROM analytical.no_data_months n
                         WHERE n.branch_analyte_id = ba.id AND n.period_month = $1::date AND n.voided_at IS NULL)
      ORDER BY u.full_name, un.name, a.name`,
    [`${month}-01`],
  );
  const byUser = new Map<string, { recipient: Recipient; items: CaptureDueRef[] }>();
  for (const row of rows) {
    if (row.captured >= row.level_count) continue;
    const entry = byUser.get(row.user_id) ?? { recipient: row, items: [] };
    entry.items.push(row);
    byUser.set(row.user_id, entry);
  }
  let notified = 0;
  for (const { recipient, items } of byUser.values()) {
    if (await deliver('CAPTURE_DUE', month, recipient, captureDueMail(recipient.full_name, month, items))) notified += 1;
  }
  return notified;
};

// Resumen semanal ---------------------------------------------------------------

type FollowupDigestRow = FollowupMailRef & { branch_analyte_id: number; status: 'OPEN' | 'SUBMITTED' };

const loadPendingFollowups = async (): Promise<FollowupDigestRow[]> => {
  const { rows } = await pool.query<FollowupDigestRow>(
    `SELECT f.id::int AS id, f.branch_analyte_id::int AS branch_analyte_id, a.name AS analyte_name, un.name AS branch_name,
            to_char(f.period_month, 'YYYY-MM') AS month, f.level::int AS level, f.kind, f.alert_message, f.status
       FROM analytical.followups f
       JOIN analytical.branch_analytes ba ON ba.id = f.branch_analyte_id
       JOIN analytical.analytes a ON a.id = ba.analyte_id
       JOIN public.helpdesk_asset_units un ON un.id = ba.branch_id
      WHERE f.status IN ('OPEN', 'SUBMITTED')
      ORDER BY f.period_month, a.name, f.level NULLS FIRST`,
  );
  return rows;
};

/** Registros en firma con la casilla que sigue (la primera sin firma vigente). */
const loadClosuresToSign = async (): Promise<Array<ClosureMailRef & { slot: ClosureSlot }>> => {
  const { rows } = await pool.query<ClosureMailRef & { slot: ClosureSlot }>(
    `SELECT un.name AS branch_name, ar.name AS area_name, to_char(c.period_month, 'YYYY-MM') AS month,
            c.version::int AS version,
            CASE WHEN NOT EXISTS (SELECT 1 FROM analytical.closure_signatures s
                                   WHERE s.closure_id = c.id AND s.slot = 'REVIEWED' AND s.invalidated_at IS NULL)
                 THEN 'REVIEWED' ELSE 'APPROVED' END AS slot
       FROM analytical.monthly_closures c
       JOIN public.helpdesk_asset_units un ON un.id = c.branch_id
       JOIN analytical.areas ar ON ar.id = c.area_id
      WHERE c.status = 'SIGNING'
      ORDER BY c.period_month, un.name, ar.name`,
  );
  return rows;
};

/** Arma el resumen de cada usuario a partir de los pendientes del modulo. */
export const buildDigests = (input: {
  followups: FollowupDigestRow[];
  analysts: Array<Recipient & { branch_analyte_id: number }>;
  reviewers: Recipient[];
  closures: Array<ClosureMailRef & { slot: ClosureSlot }>;
  signersBySlot: Partial<Record<ClosureSlot, Recipient[]>>;
}): Map<string, { recipient: Recipient; digest: DigestInput }> => {
  const out = new Map<string, { recipient: Recipient; digest: DigestInput }>();
  const entry = (r: Recipient) => {
    const found = out.get(r.user_id) ?? { recipient: r, digest: { toFill: [], toReview: [], toSign: [] } };
    out.set(r.user_id, found);
    return found.digest;
  };
  const open = input.followups.filter((f) => f.status === 'OPEN');
  for (const analyst of input.analysts) {
    const mine = open.filter((f) => f.branch_analyte_id === analyst.branch_analyte_id);
    if (mine.length) entry(analyst).toFill.push(...mine);
  }
  const submitted = input.followups.filter((f) => f.status === 'SUBMITTED');
  if (submitted.length) for (const reviewer of input.reviewers) entry(reviewer).toReview.push(...submitted);
  for (const closure of input.closures) {
    for (const signer of input.signersBySlot[closure.slot] ?? []) entry(signer).toSign.push(closure);
  }
  return out;
};

/** Resumen semanal de pendientes. Devuelve cuantos usuarios lo recibieron. */
export const processWeeklyDigest = async (today = new Date()): Promise<number> => {
  const key = digestKey(today, envInt('ANALYTICAL_DIGEST_WEEKDAY', DEFAULT_DIGEST_WEEKDAY, 0, 6));
  if (!key) return 0;
  const followups = await loadPendingFollowups();
  const closures = await loadClosuresToSign();
  if (!followups.length && !closures.length) return 0;
  const digests = buildDigests({
    followups,
    analysts: await analystsOf([...new Set(followups.map((f) => f.branch_analyte_id))]),
    // Los seguimientos los revisa quien puede cerrarlos, no quien firma «Revisó».
    reviewers: await usersWithModulePermission(FOLLOWUP_REVIEW),
    closures,
    signersBySlot: {
      REVIEWED: await usersWithModulePermission(SLOT_SPEC.REVIEWED.permission),
      APPROVED: await usersWithModulePermission(SLOT_SPEC.APPROVED.permission),
    },
  });
  let notified = 0;
  for (const { recipient, digest } of digests.values()) {
    if (digestIsEmpty(digest)) continue;
    if (await deliver('WEEKLY_DIGEST', key, recipient, weeklyDigestMail(recipient.full_name, digest))) notified += 1;
  }
  return notified;
};

export const processAnalyticalReminders = async (today = new Date()) => ({
  capture: await processCaptureReminders(today),
  digest: await processWeeklyDigest(today),
});

let scheduledTask: ReturnType<typeof cron.schedule> | null = null;

/** Arranque defensivo: una falla al programar el cron no tumba la API. */
export const startAnalyticalReminderScheduler = (): void => {
  if (process.env.ANALYTICAL_REMINDER_ENABLED === 'false') {
    console.log('Scheduler de recordatorios de desempeño analítico deshabilitado (ANALYTICAL_REMINDER_ENABLED=false).');
    return;
  }
  if (scheduledTask) return;
  const expression = process.env.ANALYTICAL_REMINDER_CRON || '0 8 * * *';
  try {
    scheduledTask = cron.schedule(expression, () => {
      void processAnalyticalReminders().catch((error) => {
        console.error('Error en el ciclo de recordatorios de desempeño analítico:', error);
      });
    });
    console.log(`Scheduler de recordatorios de desempeño analítico activo (cron "${expression}").`);
  } catch (error) {
    console.error('No se pudo iniciar el scheduler de desempeño analítico; la API continua sin el:', error);
  }
};
