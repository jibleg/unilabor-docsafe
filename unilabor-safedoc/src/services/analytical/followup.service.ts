import type { PoolClient } from 'pg';
import pool from '../../config/db';
import type {
  CloseFollowupInput,
  ListFollowupsQuery,
  UpdateFollowupInput,
} from '../../schemas/analytical/followup.schema';
import { getUserAccessSnapshot } from '../permission.service';
import { conflict, forbidden, invalid, notFound } from './analytical-errors';
import { FOLLOWUP_REVIEW } from './module-access';
import { auditAnalytical, monthToDate } from './analytical-shared';
import { notifyFollowupClosed, notifyFollowupReturned, notifyFollowupSubmitted } from './notify.service';

/**
 * Seguimiento de alertas (etapa 4, ANA-PRC-003 p. 14 / p. 50).
 * Llena el quimico asignado al analito (o quien administra el catalogo);
 * devuelve o cierra quien tiene ANALYTICAL.RESULTS.REVIEW.
 * OPEN -> SUBMITTED -> CLOSED; el revisor puede devolver a OPEN.
 */

const CAPTURE = 'ANALYTICAL.RESULTS.CAPTURE';
const MANAGE = 'ANALYTICAL.CATALOG.MANAGE';

export type FollowupStatus = 'OPEN' | 'SUBMITTED' | 'CLOSED' | 'VOIDED';

export interface FollowupListItem {
  id: number;
  branch_analyte_id: number;
  branch_id: number;
  branch_name: string;
  analyte_name: string;
  area_name: string;
  /** AAAA-MM */
  period_month: string;
  alert_code: string;
  level: number | null;
  kind: 'NONCONFORMITY' | 'REVIEW';
  status: FollowupStatus;
  alert_message: string;
  open_actions: number;
  updated_at: string;
}

export interface FollowupAction {
  id: number;
  action_type: 'CORRECTION' | 'CORRECTIVE' | 'PREVENTIVE';
  description: string;
  responsible: string;
  due_date: string;
  done_on: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_by_name: string | null;
}

export interface FollowupAttachment {
  id: number;
  category: 'ANA_REG_062' | 'SGC_REG_006' | 'OTHER';
  title: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by_name: string | null;
  uploaded_at: string;
  voided_at: string | null;
  void_reason: string | null;
}

export interface FollowupEvent {
  id: number;
  event: string;
  note: string | null;
  user_name: string | null;
  created_at: string;
}

export interface FollowupDetail extends FollowupListItem {
  alert_detail: unknown;
  analyst_comment: string | null;
  patient_impact: 'NONE' | 'NOT_SIGNIFICANT' | 'SIGNIFICANT' | null;
  impact_assessment: string | null;
  cause: string | null;
  reg062_folio: string | null;
  reg006_folio: string | null;
  submitted_by_name: string | null;
  submitted_at: string | null;
  review_note: string | null;
  effective: boolean | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  void_reason: string | null;
  analysts: string[];
  actions: FollowupAction[];
  attachments: FollowupAttachment[];
  events: FollowupEvent[];
  can_edit: boolean;
  can_review: boolean;
}

const LIST_SELECT = `
  SELECT f.id::int AS id, f.branch_analyte_id::int AS branch_analyte_id, u.id::int AS branch_id, u.name AS branch_name,
         a.name AS analyte_name, ar.name AS area_name, to_char(f.period_month, 'YYYY-MM') AS period_month,
         f.alert_code, f.level::int AS level, f.kind, f.status, f.alert_message, f.updated_at,
         (SELECT COUNT(*)::int FROM analytical.followup_actions x
           WHERE x.followup_id = f.id AND x.done_on IS NULL AND x.cancelled_at IS NULL) AS open_actions
    FROM analytical.followups f
    JOIN analytical.branch_analytes ba ON ba.id = f.branch_analyte_id
    JOIN analytical.analytes a ON a.id = ba.analyte_id
    JOIN analytical.areas ar ON ar.id = a.area_id
    JOIN public.helpdesk_asset_units u ON u.id = ba.branch_id`;

export const listFollowups = async (filters: ListFollowupsQuery): Promise<FollowupListItem[]> => {
  const { rows } = await pool.query<FollowupListItem>(
    `${LIST_SELECT}
      WHERE ($1::bigint IS NULL OR ba.branch_id = $1)
        AND ($2::text IS NULL OR f.status = $2)
        AND ($3::text IS NULL OR f.kind = $3)
        AND ($4::date IS NULL OR f.period_month >= $4::date)
        AND ($5::date IS NULL OR f.period_month <= $5::date)
      ORDER BY CASE f.status WHEN 'OPEN' THEN 0 WHEN 'SUBMITTED' THEN 1 WHEN 'CLOSED' THEN 2 ELSE 3 END,
               f.period_month DESC, u.name, a.name, f.level NULLS FIRST
      LIMIT 1000`,
    [
      filters.branch_id ?? null,
      filters.status ?? null,
      filters.kind ?? null,
      filters.month_from ? monthToDate(filters.month_from) : null,
      filters.month_to ? monthToDate(filters.month_to) : null,
    ],
  );
  return rows;
};

interface Access {
  canEdit: boolean;
  canReview: boolean;
}

/** Puede llenar: quimico asignado (con CAPTURE) o quien administra; revisar: REVIEW. */
const accessFor = async (userId: string, branchAnalyteId: number): Promise<Access> => {
  const { permissions } = await getUserAccessSnapshot(userId);
  let canEdit = permissions.includes(MANAGE);
  if (!canEdit && permissions.includes(CAPTURE)) {
    const { rowCount } = await pool.query(
      `SELECT 1 FROM analytical.branch_analyte_analysts
        WHERE branch_analyte_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [branchAnalyteId, userId],
    );
    canEdit = Boolean(rowCount);
  }
  return { canEdit, canReview: permissions.includes(FOLLOWUP_REVIEW) };
};

export const getFollowup = async (id: number, userId: string): Promise<FollowupDetail> => {
  const { rows } = await pool.query<
    Omit<FollowupDetail, 'actions' | 'attachments' | 'events' | 'can_edit' | 'can_review'>
  >(
    `SELECT base.*, f.alert_detail, f.analyst_comment, f.patient_impact, f.impact_assessment, f.cause,
            f.reg062_folio, f.reg006_folio, su.full_name AS submitted_by_name, f.submitted_at, f.review_note,
            f.effective, ru.full_name AS reviewed_by_name, f.reviewed_at, f.void_reason,
            COALESCE((SELECT array_agg(us.full_name ORDER BY us.full_name)
                        FROM analytical.branch_analyte_analysts aa JOIN public.users us ON us.id = aa.user_id
                       WHERE aa.branch_analyte_id = f.branch_analyte_id AND aa.revoked_at IS NULL), '{}') AS analysts
       FROM (${LIST_SELECT} WHERE f.id = $1) base
       JOIN analytical.followups f ON f.id = base.id
       LEFT JOIN public.users su ON su.id = f.submitted_by_user_id
       LEFT JOIN public.users ru ON ru.id = f.reviewed_by_user_id`,
    [id],
  );
  const base = rows[0] ?? notFound('Seguimiento no encontrado.');
  const [actions, attachments, events, access] = await Promise.all([
    pool.query<FollowupAction>(
      `SELECT x.id::int AS id, x.action_type, x.description, x.responsible, to_char(x.due_date, 'YYYY-MM-DD') AS due_date,
              to_char(x.done_on, 'YYYY-MM-DD') AS done_on, x.cancelled_at, x.cancel_reason, u.full_name AS created_by_name
         FROM analytical.followup_actions x LEFT JOIN public.users u ON u.id = x.created_by_user_id
        WHERE x.followup_id = $1 ORDER BY x.created_at`,
      [id],
    ),
    pool.query<FollowupAttachment>(
      `SELECT t.id::int AS id, t.category, t.title, t.original_name, t.mime_type, t.size_bytes::int AS size_bytes,
              u.full_name AS uploaded_by_name, t.uploaded_at, t.voided_at, t.void_reason
         FROM analytical.followup_attachments t LEFT JOIN public.users u ON u.id = t.uploaded_by_user_id
        WHERE t.followup_id = $1 ORDER BY t.uploaded_at`,
      [id],
    ),
    pool.query<FollowupEvent>(
      `SELECT e.id::int AS id, e.event, e.note, u.full_name AS user_name, e.created_at
         FROM analytical.followup_events e LEFT JOIN public.users u ON u.id = e.user_id
        WHERE e.followup_id = $1 ORDER BY e.created_at, e.id`,
      [id],
    ),
    accessFor(userId, base.branch_analyte_id),
  ]);
  return {
    ...base,
    actions: actions.rows,
    attachments: attachments.rows,
    events: events.rows,
    can_edit: access.canEdit && base.status === 'OPEN',
    can_review: access.canReview && base.status === 'SUBMITTED',
  };
};

interface LockedFollowup {
  id: number;
  branch_analyte_id: number;
  kind: 'NONCONFORMITY' | 'REVIEW';
  status: FollowupStatus;
}

/**
 * Abre transaccion, bloquea el seguimiento y valida estado y permiso antes de `work`.
 * `role`: 'edit' (quimico, estado OPEN) o 'review' (revisor, estado SUBMITTED).
 */
export const withFollowup = async <T>(
  id: number,
  userId: string,
  role: 'edit' | 'review',
  work: (client: PoolClient, followup: LockedFollowup) => Promise<T>,
): Promise<T> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<LockedFollowup>(
      `SELECT id::int AS id, branch_analyte_id::int AS branch_analyte_id, kind, status
         FROM analytical.followups WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const followup = rows[0] ?? notFound('Seguimiento no encontrado.');
    const access = await accessFor(userId, followup.branch_analyte_id);
    if (role === 'edit') {
      if (!access.canEdit) forbidden('Solo el químico asignado al analito puede llenar este seguimiento.');
      if (followup.status !== 'OPEN') conflict('El seguimiento ya no está abierto: no se puede modificar.');
    } else {
      if (!access.canReview) forbidden('Se requiere el permiso de revisión del módulo.');
      if (followup.status !== 'SUBMITTED') conflict('El seguimiento no está enviado a revisión.');
    }
    const result = await work(client, followup);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

export const addEvent = (client: PoolClient, followupId: number, event: string, note: string | null, userId: string) =>
  client.query('INSERT INTO analytical.followup_events (followup_id, event, note, user_id) VALUES ($1, $2, $3, $4)', [
    followupId,
    event,
    note,
    userId,
  ]);

const EDIT_KEYS = [
  'analyst_comment',
  'patient_impact',
  'impact_assessment',
  'cause',
  'reg062_folio',
  'reg006_folio',
] as const;
const FIELD_LABEL: Record<(typeof EDIT_KEYS)[number], string> = {
  analyst_comment: 'comentario',
  patient_impact: 'impacto',
  impact_assessment: 'evaluación del impacto',
  cause: 'causa',
  reg062_folio: 'folio ANA-REG-062',
  reg006_folio: 'folio SGC-REG-006',
};

export const updateFollowup = async (
  id: number,
  input: UpdateFollowupInput,
  userId: string,
): Promise<FollowupDetail> => {
  await withFollowup(id, userId, 'edit', async (client) => {
    const keys = EDIT_KEYS.filter((key) => input[key] !== undefined);
    if (!keys.length) return;
    const { rows } = await client.query<Record<string, unknown>>(
      `SELECT ${keys.join(', ')} FROM analytical.followups WHERE id = $1`,
      [id],
    );
    const changed = keys.filter((key) => (rows[0]![key] ?? null) !== (input[key] ?? null));
    if (!changed.length) return;
    const sets = changed.map((key, i) => `${key} = $${i + 2}`).join(', ');
    await client.query(
      `UPDATE analytical.followups SET ${sets}, updated_by_user_id = $${changed.length + 2}, updated_at = NOW() WHERE id = $1`,
      [id, ...changed.map((key) => input[key] ?? null), userId],
    );
    await addEvent(client, id, 'UPDATED', `Actualizó: ${changed.map((key) => FIELD_LABEL[key]).join(', ')}.`, userId);
  });
  return getFollowup(id, userId);
};

/** Requisitos para enviar a revision (lo que el procedimiento pide documentar). */
const assertReadyToSubmit = async (client: PoolClient, followup: LockedFollowup) => {
  const { rows } = await client.query<{
    analyst_comment: string | null;
    patient_impact: string | null;
    impact_assessment: string | null;
    cause: string | null;
    reg062_folio: string | null;
    reg006_folio: string | null;
    actions: number;
    reg062_files: number;
  }>(
    `SELECT f.analyst_comment, f.patient_impact, f.impact_assessment, f.cause, f.reg062_folio, f.reg006_folio,
            (SELECT COUNT(*)::int FROM analytical.followup_actions x WHERE x.followup_id = f.id AND x.cancelled_at IS NULL) AS actions,
            (SELECT COUNT(*)::int FROM analytical.followup_attachments t
              WHERE t.followup_id = f.id AND t.voided_at IS NULL AND t.category = 'ANA_REG_062') AS reg062_files
       FROM analytical.followups f WHERE f.id = $1`,
    [followup.id],
  );
  const f = rows[0]!;
  const missing: string[] = [];
  if (followup.kind === 'REVIEW') {
    if (!f.analyst_comment) missing.push('el comentario de la revisión');
  } else {
    if (!f.patient_impact) missing.push('el impacto en los resultados de pacientes');
    if (!f.impact_assessment) missing.push('cómo se evaluó el impacto');
    if (!f.cause) missing.push('la causa');
    if (!f.actions) missing.push('al menos una acción');
    if (f.patient_impact === 'SIGNIFICANT') {
      if (!f.reg062_folio) missing.push('el folio del ANA-REG-062');
      if (!f.reg006_folio) missing.push('el folio del SGC-REG-006');
      if (!f.reg062_files) missing.push('el ANA-REG-062 adjunto');
    }
  }
  if (missing.length) invalid(`Para enviar a revisión falta: ${missing.join(', ')}.`);
};

export const submitFollowup = async (id: number, userId: string): Promise<FollowupDetail> => {
  const followup = await withFollowup(id, userId, 'edit', async (client, locked) => {
    await assertReadyToSubmit(client, locked);
    await client.query(
      `UPDATE analytical.followups
          SET status = 'SUBMITTED', submitted_by_user_id = $2, submitted_at = NOW(), updated_by_user_id = $2, updated_at = NOW()
        WHERE id = $1`,
      [id, userId],
    );
    await addEvent(client, id, 'SUBMITTED', null, userId);
    return locked;
  });
  await auditAnalytical(userId, 'analytical_followup_submitted', 'analytical_followup', id, { kind: followup.kind });
  void notifyFollowupSubmitted(id, userId);
  return getFollowup(id, userId);
};

export const returnFollowup = async (id: number, note: string, userId: string): Promise<FollowupDetail> => {
  await withFollowup(id, userId, 'review', async (client) => {
    await client.query(
      `UPDATE analytical.followups SET status = 'OPEN', review_note = $2, updated_by_user_id = $3, updated_at = NOW()
        WHERE id = $1`,
      [id, note, userId],
    );
    await addEvent(client, id, 'RETURNED', note, userId);
  });
  await auditAnalytical(userId, 'analytical_followup_returned', 'analytical_followup', id, {});
  void notifyFollowupReturned(id, note, userId);
  return getFollowup(id, userId);
};

/** Cierre: en una ficha, todas las acciones vigentes hechas y eficacia verificada. */
export const closeFollowup = async (id: number, input: CloseFollowupInput, userId: string): Promise<FollowupDetail> => {
  await withFollowup(id, userId, 'review', async (client, locked) => {
    if (locked.kind === 'NONCONFORMITY') {
      const { rows } = await client.query<{ pending: number }>(
        `SELECT COUNT(*)::int AS pending FROM analytical.followup_actions
          WHERE followup_id = $1 AND cancelled_at IS NULL AND done_on IS NULL`,
        [id],
      );
      if (rows[0]!.pending) invalid('Hay acciones sin realizar: devuelva la ficha para que se completen.');
      if (input.effective === null) invalid('Indique si las acciones fueron eficaces.');
      if (input.effective === false) invalid('Si las acciones no fueron eficaces, devuelva la ficha con lo que falta.');
    }
    await client.query(
      `UPDATE analytical.followups
          SET status = 'CLOSED', review_note = $2, effective = $3, reviewed_by_user_id = $4, reviewed_at = NOW(),
              updated_by_user_id = $4, updated_at = NOW()
        WHERE id = $1`,
      [id, input.note, locked.kind === 'NONCONFORMITY' ? input.effective : null, userId],
    );
    await addEvent(client, id, 'CLOSED', input.note, userId);
  });
  await auditAnalytical(userId, 'analytical_followup_closed', 'analytical_followup', id, {
    effective: input.effective,
  });
  void notifyFollowupClosed(id, input.note, userId);
  return getFollowup(id, userId);
};
