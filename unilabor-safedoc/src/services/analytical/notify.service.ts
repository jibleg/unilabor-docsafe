import pool from '../../config/db';
import { sendEmailNotification } from '../notification.service';
import { CLOSURE_SLOTS, SLOT_SPEC, type ClosureSlot } from './ana-reg-053.format';
import {
  closureApprovedMail,
  closureReopenedMail,
  closureSignatureDueMail,
  followupClosedMail,
  followupReturnedMail,
  followupSubmittedMail,
  followupsOpenedMail,
  type ClosureMailRef,
  type FollowupMailRef,
  type MailMessage,
} from './notify-messages';

/**
 * Avisos por correo del modulo, por evento. Nunca lanzan ni bloquean la
 * operacion que los origina (se llaman con `void`): un correo que falla queda
 * en la bandeja de salida general con su error. Quien hizo la accion no recibe
 * el aviso de su propia accion.
 *
 * Destinatarios: el quimico asignado al analito-sucursal (llena seguimientos y
 * recibe recordatorios de captura); revisores y quienes autorizan = usuarios con
 * un rol DEL MODULO que tenga el permiso (el superusuario del sistema no cuenta,
 * igual que en la asignacion de quimicos).
 */

export interface Recipient {
  user_id: string;
  full_name: string;
  email: string | null;
}

const TEMPLATE = 'analytical_notice';

/** Usuarios activos con un rol activo del modulo que incluya el permiso. */
export const usersWithModulePermission = async (permission: string): Promise<Recipient[]> => {
  const { rows } = await pool.query<Recipient>(
    `SELECT DISTINCT u.id AS user_id, u.full_name, u.email
       FROM public.users u
       JOIN public.user_roles ur ON ur.user_id = u.id AND ur.is_active
       JOIN public.roles r ON r.id = ur.role_id AND r.is_active
       JOIN public.modules m ON m.id = r.module_id AND UPPER(m.code) = 'ANALYTICAL'
       JOIN public.role_permissions rp ON rp.role_id = r.id
       JOIN public.permissions p ON p.id = rp.permission_id AND UPPER(p.code) = $1
      WHERE u.is_active`,
    [permission],
  );
  return rows;
};

/** Quimicos con asignacion vigente en los analitos-sucursal indicados. */
export const analystsOf = async (branchAnalyteIds: number[]): Promise<Array<Recipient & { branch_analyte_id: number }>> => {
  if (!branchAnalyteIds.length) return [];
  const { rows } = await pool.query<Recipient & { branch_analyte_id: number }>(
    `SELECT aa.branch_analyte_id::int AS branch_analyte_id, u.id AS user_id, u.full_name, u.email
       FROM analytical.branch_analyte_analysts aa
       JOIN public.users u ON u.id = aa.user_id AND u.is_active
      WHERE aa.branch_analyte_id = ANY($1::bigint[]) AND aa.revoked_at IS NULL`,
    [branchAnalyteIds],
  );
  return rows;
};

const userName = async (userId: string): Promise<string> => {
  const { rows } = await pool.query<{ full_name: string }>('SELECT full_name FROM public.users WHERE id = $1', [userId]);
  return rows[0]?.full_name ?? 'Un usuario';
};

/** Envia a cada destinatario (sin repetir y sin el autor) el mensaje que le corresponde. */
export const sendEach = async (
  recipients: Recipient[],
  build: (recipient: Recipient) => MailMessage,
  excludeUserId: string | null,
): Promise<number> => {
  const seen = new Set<string>(excludeUserId ? [excludeUserId] : []);
  let sent = 0;
  for (const recipient of recipients) {
    if (seen.has(recipient.user_id)) continue;
    seen.add(recipient.user_id);
    const message = build(recipient);
    if (await sendEmailNotification(recipient.email, message.subject, message.body, TEMPLATE)) sent += 1;
  }
  return sent;
};

/** Ejecuta un aviso sin dejar escapar errores. */
const safely = async (label: string, work: () => Promise<unknown>) => {
  try {
    await work();
  } catch (error) {
    console.error(`[analytical] aviso por correo (${label}):`, error);
  }
};

// Seguimientos ---------------------------------------------------------------

interface FollowupRow extends FollowupMailRef {
  branch_analyte_id: number;
  submitted_by_user_id: string | null;
}

export const loadFollowupRefs = async (ids: number[]): Promise<FollowupRow[]> => {
  if (!ids.length) return [];
  const { rows } = await pool.query<FollowupRow>(
    `SELECT f.id::int AS id, f.branch_analyte_id::int AS branch_analyte_id, a.name AS analyte_name,
            un.name AS branch_name, to_char(f.period_month, 'YYYY-MM') AS month, f.level::int AS level,
            f.kind, f.alert_message, f.submitted_by_user_id
       FROM analytical.followups f
       JOIN analytical.branch_analytes ba ON ba.id = f.branch_analyte_id
       JOIN analytical.analytes a ON a.id = ba.analyte_id
       JOIN public.helpdesk_asset_units un ON un.id = ba.branch_id
      WHERE f.id = ANY($1::bigint[])
      ORDER BY f.period_month, a.name, f.level NULLS FIRST`,
    [ids],
  );
  return rows;
};

/** Alertas nuevas o reabiertas tras una captura: un correo por quimico con las suyas. */
export const notifyFollowupsOpened = (followupIds: number[], actorId: string | null) =>
  safely('seguimientos abiertos', async () => {
    const refs = await loadFollowupRefs(followupIds);
    const analysts = await analystsOf([...new Set(refs.map((r) => r.branch_analyte_id))]);
    const byUser = new Map<string, { recipient: Recipient; items: FollowupRow[] }>();
    for (const analyst of analysts) {
      const entry = byUser.get(analyst.user_id) ?? { recipient: analyst, items: [] };
      entry.items.push(...refs.filter((r) => r.branch_analyte_id === analyst.branch_analyte_id));
      byUser.set(analyst.user_id, entry);
    }
    for (const { recipient, items } of byUser.values()) {
      if (!items.length) continue;
      await sendEach([recipient], (r) => followupsOpenedMail(r.full_name, items), actorId);
    }
  });

export const notifyFollowupSubmitted = (followupId: number, actorId: string) =>
  safely('seguimiento enviado', async () => {
    const [ref] = await loadFollowupRefs([followupId]);
    if (!ref) return;
    const by = await userName(actorId);
    const reviewers = await usersWithModulePermission('ANALYTICAL.RESULTS.REVIEW');
    await sendEach(reviewers, (r) => followupSubmittedMail(r.full_name, ref, by), actorId);
  });

export const notifyFollowupReturned = (followupId: number, note: string, actorId: string) =>
  safely('seguimiento devuelto', async () => {
    const [ref] = await loadFollowupRefs([followupId]);
    if (!ref) return;
    const by = await userName(actorId);
    const recipients: Recipient[] = await analystsOf([ref.branch_analyte_id]);
    if (ref.submitted_by_user_id) {
      const { rows } = await pool.query<Recipient>(
        'SELECT id AS user_id, full_name, email FROM public.users WHERE id = $1 AND is_active',
        [ref.submitted_by_user_id],
      );
      recipients.unshift(...rows);
    }
    await sendEach(recipients, (r) => followupReturnedMail(r.full_name, ref, by, note), actorId);
  });

export const notifyFollowupClosed = (followupId: number, note: string | null, actorId: string) =>
  safely('seguimiento cerrado', async () => {
    const [ref] = await loadFollowupRefs([followupId]);
    if (!ref?.submitted_by_user_id) return;
    const by = await userName(actorId);
    const { rows } = await pool.query<Recipient>(
      'SELECT id AS user_id, full_name, email FROM public.users WHERE id = $1 AND is_active',
      [ref.submitted_by_user_id],
    );
    await sendEach(rows, (r) => followupClosedMail(r.full_name, ref, by, note), actorId);
  });

// Cierre mensual -------------------------------------------------------------

interface ClosureRow extends ClosureMailRef {
  branch_id: number;
  area_id: number;
}

const loadClosureRef = async (closureId: number): Promise<ClosureRow | null> => {
  const { rows } = await pool.query<ClosureRow>(
    `SELECT c.branch_id::int AS branch_id, c.area_id::int AS area_id, un.name AS branch_name, ar.name AS area_name,
            to_char(c.period_month, 'YYYY-MM') AS month, c.version::int AS version
       FROM analytical.monthly_closures c
       JOIN public.helpdesk_asset_units un ON un.id = c.branch_id
       JOIN analytical.areas ar ON ar.id = c.area_id
      WHERE c.id = $1`,
    [closureId],
  );
  return rows[0] ?? null;
};

/** Firmantes del cierre; con `onlyValid`, solo las firmas vigentes. */
const closureSigners = async (closureId: number, onlyValid: boolean): Promise<Recipient[]> => {
  const { rows } = await pool.query<Recipient>(
    `SELECT u.id AS user_id, u.full_name, u.email
       FROM analytical.closure_signatures s JOIN public.users u ON u.id = s.user_id AND u.is_active
      WHERE s.closure_id = $1 AND ($2::boolean = FALSE OR s.invalidated_at IS NULL)
      ORDER BY s.signed_at`,
    [closureId, onlyValid],
  );
  return rows;
};

/** Siguiente casilla del orden de firmas, o null tras la ultima. */
export const nextSlot = (slot: ClosureSlot): ClosureSlot | null => CLOSURE_SLOTS[CLOSURE_SLOTS.indexOf(slot) + 1] ?? null;

/** Tras firmar: aviso a quien sigue; con la ultima firma, a los firmantes anteriores. */
export const notifyClosureSigned = (closureId: number, slot: ClosureSlot, actorId: string) =>
  safely('firma de cierre', async () => {
    const ref = await loadClosureRef(closureId);
    if (!ref) return;
    const by = await userName(actorId);
    const next = nextSlot(slot);
    if (next) {
      const signers = await usersWithModulePermission(SLOT_SPEC[next].permission);
      await sendEach(signers, (r) => closureSignatureDueMail(r.full_name, ref, slot, by, next), actorId);
      return;
    }
    await sendEach(await closureSigners(closureId, true), (r) => closureApprovedMail(r.full_name, ref, by), actorId);
  });

/** Reapertura: a quienes habian firmado y a los quimicos del area en la sede. */
export const notifyClosureReopened = (closureId: number, reason: string, actorId: string) =>
  safely('reapertura de cierre', async () => {
    const ref = await loadClosureRef(closureId);
    if (!ref) return;
    const by = await userName(actorId);
    const { rows: ids } = await pool.query<{ id: number }>(
      `SELECT ba.id::int AS id FROM analytical.branch_analytes ba JOIN analytical.analytes a ON a.id = ba.analyte_id
        WHERE ba.branch_id = $1 AND a.area_id = $2 AND ba.is_active`,
      [ref.branch_id, ref.area_id],
    );
    const recipients = [...(await closureSigners(closureId, false)), ...(await analystsOf(ids.map((r) => r.id)))];
    await sendEach(recipients, (r) => closureReopenedMail(r.full_name, ref, by, reason), actorId);
  });
