import fs from 'fs';
import path from 'path';
import pool from '../../config/db';
import type {
  AttachmentFieldsInput,
  CreateActionInput,
  UpdateActionInput,
} from '../../schemas/analytical/followup.schema';
import { conflict, invalid, notFound } from './analytical-errors';
import { auditAnalytical } from './analytical-shared';
import { addEvent, getFollowup, withFollowup, type FollowupDetail } from './followup.service';

/**
 * Acciones y adjuntos de un seguimiento. Solo mientras esta abierto y solo el
 * quimico que lo llena. Nada se borra: una accion se cancela con motivo y un
 * adjunto se anula con motivo (el archivo se conserva).
 */

const ACTION_LABEL = {
  CORRECTION: 'Corrección',
  CORRECTIVE: 'Acción correctiva',
  PREVENTIVE: 'Acción preventiva',
} as const;
const CATEGORY_LABEL = { ANA_REG_062: 'ANA-REG-062', SGC_REG_006: 'SGC-REG-006', OTHER: 'Otro' } as const;

export const addAction = async (id: number, input: CreateActionInput, userId: string): Promise<FollowupDetail> => {
  await withFollowup(id, userId, 'edit', async (client) => {
    await client.query(
      `INSERT INTO analytical.followup_actions
         (followup_id, action_type, description, responsible, due_date, created_by_user_id, updated_by_user_id)
       VALUES ($1, $2, $3, $4, $5::date, $6, $6)`,
      [id, input.action_type, input.description, input.responsible, input.due_date, userId],
    );
    await addEvent(client, id, 'ACTION_ADDED', `${ACTION_LABEL[input.action_type]}: ${input.description}`, userId);
  });
  return getFollowup(id, userId);
};

export const updateAction = async (
  id: number,
  actionId: number,
  input: UpdateActionInput,
  userId: string,
): Promise<FollowupDetail> => {
  await withFollowup(id, userId, 'edit', async (client) => {
    const { rows } = await client.query<{ description: string; cancelled_at: string | null }>(
      'SELECT description, cancelled_at FROM analytical.followup_actions WHERE id = $1 AND followup_id = $2 FOR UPDATE',
      [actionId, id],
    );
    const action = rows[0] ?? notFound('Acción no encontrada.');
    if (action.cancelled_at) conflict('La acción está cancelada: no se modifica.');
    const today = new Date().toISOString().slice(0, 10);
    if (input.done_on && input.done_on > today) invalid('La fecha de realización no puede ser futura.');
    await client.query(
      `UPDATE analytical.followup_actions
          SET description = COALESCE($3, description), responsible = COALESCE($4, responsible),
              due_date = COALESCE($5::date, due_date),
              done_on = CASE WHEN $6::boolean THEN $7::date ELSE done_on END,
              cancelled_at = CASE WHEN $8::text IS NOT NULL THEN NOW() ELSE cancelled_at END,
              cancel_reason = COALESCE($8, cancel_reason),
              updated_by_user_id = $9, updated_at = NOW()
        WHERE id = $1 AND followup_id = $2`,
      [
        actionId,
        id,
        input.description ?? null,
        input.responsible ?? null,
        input.due_date ?? null,
        input.done_on !== undefined,
        input.done_on ?? null,
        input.cancel_reason ?? null,
        userId,
      ],
    );
    const what = input.cancel_reason
      ? `Canceló «${action.description}»: ${input.cancel_reason}`
      : input.done_on
        ? `Marcó realizada «${action.description}» (${input.done_on}).`
        : `Editó «${action.description}».`;
    await addEvent(client, id, 'ACTION_UPDATED', what, userId);
  });
  return getFollowup(id, userId);
};

export interface UploadedFile {
  path: string;
  originalname: string;
  mimetype: string;
  size: number;
}

export const addAttachment = async (
  id: number,
  file: UploadedFile,
  input: AttachmentFieldsInput,
  userId: string,
): Promise<FollowupDetail> => {
  await withFollowup(id, userId, 'edit', async (client) => {
    await client.query(
      `INSERT INTO analytical.followup_attachments
         (followup_id, category, title, file_path, original_name, mime_type, size_bytes, uploaded_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, input.category, input.title, file.path, file.originalname, file.mimetype, file.size, userId],
    );
    await addEvent(client, id, 'ATTACHMENT_ADDED', `${CATEGORY_LABEL[input.category]}: ${input.title}`, userId);
  });
  await auditAnalytical(userId, 'analytical_followup_attachment_added', 'analytical_followup', id, {
    category: input.category,
    title: input.title,
  });
  return getFollowup(id, userId);
};

export const voidAttachment = async (
  id: number,
  attachmentId: number,
  reason: string,
  userId: string,
): Promise<FollowupDetail> => {
  await withFollowup(id, userId, 'edit', async (client) => {
    const { rows } = await client.query<{ title: string; voided_at: string | null }>(
      'SELECT title, voided_at FROM analytical.followup_attachments WHERE id = $1 AND followup_id = $2 FOR UPDATE',
      [attachmentId, id],
    );
    const attachment = rows[0] ?? notFound('Adjunto no encontrado.');
    if (attachment.voided_at) conflict('El adjunto ya está anulado.');
    await client.query(
      `UPDATE analytical.followup_attachments SET voided_at = NOW(), voided_by_user_id = $3, void_reason = $4
        WHERE id = $1 AND followup_id = $2`,
      [attachmentId, id, userId, reason],
    );
    await addEvent(client, id, 'ATTACHMENT_VOIDED', `Anuló «${attachment.title}»: ${reason}`, userId);
  });
  return getFollowup(id, userId);
};

/** Ruta del archivo de un adjunto (tambien de los anulados: son evidencia). */
export const resolveAttachmentFile = async (id: number, attachmentId: number) => {
  const { rows } = await pool.query<{ file_path: string; mime_type: string; original_name: string }>(
    'SELECT file_path, mime_type, original_name FROM analytical.followup_attachments WHERE id = $1 AND followup_id = $2',
    [attachmentId, id],
  );
  const row = rows[0] ?? notFound('Adjunto no encontrado.');
  const absolute = path.isAbsolute(row.file_path) ? row.file_path : path.resolve(process.cwd(), row.file_path);
  if (!fs.existsSync(absolute)) notFound('El archivo del adjunto no se encuentra en el servidor.');
  return { absolute, mimeType: row.mime_type, originalName: row.original_name };
};
