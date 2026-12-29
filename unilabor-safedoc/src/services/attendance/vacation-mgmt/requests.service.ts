import { createHash } from 'crypto';
import pool from '../../../config/db';
import { withTransaction, type Queryable } from '../../../utils/transaction';
import { writeSignaturePng } from '../../../utils/signature-image';
import { conflict, invalid, notFound } from '../attendance-errors';
import { assertNoticeSigned } from '../privacy-notice.service';
import type { VacationRequestKind } from '../engine/vacation-rules';
import { applyEffects, createVacationIncidents, loadTypeIds, removeVacationDays, type AffectedRange } from './apply.service';
import { evaluateEmployeeDraft, loadEmployeeVacationDays, type DraftContextResult } from './context.service';
import { notify } from './notices.service';

/**
 * Solicitudes y cambios de vacaciones (REH-REG-016):
 *   * request            solicitud del semestre (dentro o fuera de la ventana)
 *   * privileged_change  agregar / quitar / mover con privilegio (anticipacion corta)
 *   * force_majeure      quitar / mover por fuerza mayor (sin privilegio)
 *   * authority_move     RH mueve por autoridad (se aplica al momento)
 *   * direct_assignment  RH asigna a quien no solicito (se aplica al momento; se acepta al recibir el aviso)
 * Las tres primeras esperan la resolucion de RH. Nada se borra.
 */

export const KIND_LABELS: Record<VacationRequestKind | 'collective', string> = {
  request: 'Solicitud',
  privileged_change: 'Cambio con privilegio',
  force_majeure: 'Cambio por fuerza mayor',
  authority_move: 'Movimiento por autoridad de RH',
  direct_assignment: 'Asignación directa de RH',
  collective: 'Días colectivos',
};

const EMPLOYEE_KINDS: ReadonlySet<VacationRequestKind> = new Set(['request', 'privileged_change', 'force_majeure']);

const nextFolio = async (db: Queryable): Promise<string> => {
  const { rows } = await db.query<{ n: string }>("SELECT nextval('attendance.vacation_request_folio_seq')::text AS n");
  return `REH-REG-016-${String(rows[0]?.n ?? '0').padStart(5, '0')}`;
};

const lockEmployee = (db: Queryable, employeeId: number) => db.query('SELECT pg_advisory_xact_lock(7102, $1::int)', [employeeId]);

/** Una solicitud a la vez: dos personas no pueden tomar juntas el ultimo lugar de un dia (limite por dia). */
const lockDailyLimit = (db: Queryable) => db.query('SELECT pg_advisory_xact_lock(7106, 1)');

const failOnErrors = (result: DraftContextResult): void => {
  if (result.evaluation.errors.length) {
    invalid(result.evaluation.errors.join(' '), { errors: result.evaluation.errors, warnings: result.evaluation.warnings });
  }
};

const evaluationSnapshot = (result: DraftContextResult) => ({
  warnings: result.evaluation.warnings,
  days: result.evaluation.days,
  add_working_days: result.evaluation.add_working_days,
  remove_working_days: result.evaluation.remove_working_days,
  net_days: result.evaluation.net_days,
  same_role: result.same_role,
  position_quota: result.position_quota,
  quota_available: result.allotment.available_days,
  legal_available: result.legal_available,
  privileged: result.privileged,
});

const insertDays = async (db: Queryable, requestId: number, result: DraftContextResult, decision: 'pending' | 'approved'): Promise<void> => {
  const days = result.evaluation.days;
  if (days.length === 0) return;
  await db.query(
    `INSERT INTO attendance.vacation_request_days (request_id, day_date, operation, is_working_day, decision)
     SELECT $1, v.day, v.op, v.working, $5
       FROM unnest($2::date[], $3::text[], $4::boolean[]) AS v(day, op, working)`,
    [requestId, days.map((day) => day.date), days.map((day) => day.operation), days.map((day) => day.working), decision],
  );
};

const validateSubstitute = async (db: Queryable, employeeId: number, substituteId: number | null | undefined, dates: string[], warnings: string[]) => {
  if (!substituteId) return;
  if (substituteId === employeeId) invalid('El suplente no puede ser la misma persona.');
  const { rows } = await db.query<{ full_name: string }>('SELECT full_name FROM public.employees WHERE id = $1 AND is_active', [substituteId]);
  const substitute = rows[0];
  if (!substitute) return invalid('El suplente no existe o esta dado de baja.');
  if (dates.length === 0) return;
  const sorted = [...dates].sort();
  const busy = await loadEmployeeVacationDays(substituteId, sorted[0]!, sorted[sorted.length - 1]!, db);
  const overlap = dates.filter((date) => busy.approved.has(date) || busy.collective.has(date));
  if (overlap.length) warnings.push(`El suplente ${substitute.full_name} tambien esta de vacaciones en ${overlap.length} de esos dias.`);
};

export interface SubmitInput {
  employeeId: number;
  kind: VacationRequestKind;
  addDays: string[];
  removeDays: string[];
  reason?: string | null | undefined;
  substituteEmployeeId?: number | null | undefined;
  parentRequestId?: number | null | undefined;
  /** PNG de la firma grafica del colaborador (obligatoria en sus tramites). */
  signaturePng: Buffer | null;
  userId: string;
  /** RH la captura a nombre del colaborador (p. ej. entrego el formato en papel). */
  onBehalf: boolean;
}

export interface SubmitResult {
  id: number;
  folio: string;
  warnings: string[];
}

/** Envio de una solicitud o cambio del colaborador (o capturado por RH a su nombre). */
export const submitRequest = async (input: SubmitInput): Promise<SubmitResult> => {
  if (!EMPLOYEE_KINDS.has(input.kind)) invalid('Tipo de tramite no valido para el colaborador.');
  if (!input.signaturePng && !input.onBehalf) invalid('Traza tu firma para enviar la solicitud.');
  const reason = input.reason?.trim() || null;
  if (input.kind === 'force_majeure' && (!reason || reason.length < 5)) invalid('Explica el motivo de fuerza mayor (minimo 5 caracteres).');
  const result = await withTransaction(async (client) => {
    await lockEmployee(client, input.employeeId);
    // Candado del aviso de privacidad. La captura de RH (formato en papel) no lo lleva.
    if (!input.onBehalf) await assertNoticeSigned(input.employeeId, client);
    await lockDailyLimit(client);
    const context = await evaluateEmployeeDraft(
      { employeeId: input.employeeId, kind: input.kind, addDays: input.addDays, removeDays: input.removeDays, bySelf: !input.onBehalf },
      client,
    );
    if (!context.profile.is_active) invalid('El colaborador esta dado de baja.');
    failOnErrors(context);
    const warnings = [...context.evaluation.warnings];
    await validateSubstitute(client, input.employeeId, input.substituteEmployeeId, input.addDays, warnings);
    const folio = await nextFolio(client);
    const signaturePath = input.signaturePng ? writeSignaturePng(input.signaturePng, 'VAC') : null;
    const sha = input.signaturePng ? createHash('sha256').update(input.signaturePng).digest('hex') : null;
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO attendance.vacation_requests
         (folio, employee_id, semester_id, kind, status, parent_request_id, is_extemporaneous, is_privileged, captured_on_behalf,
          submitted_by_user_id, employee_signature_path, employee_signature_sha256, reason, substitute_employee_id,
          requested_days, evaluation, window_tier)
       VALUES ($1, $2, $3, $4, 'submitted', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       RETURNING id::text`,
      [
        folio, input.employeeId, context.semester.id, input.kind, input.parentRequestId ?? null, context.evaluation.extemporaneous,
        context.privileged, input.onBehalf, input.userId, signaturePath, sha, reason, input.substituteEmployeeId ?? null,
        context.evaluation.net_days, JSON.stringify({ ...evaluationSnapshot(context), warnings }),
        // Subventana en que llega (define su prioridad); solo compiten las solicitudes dentro de la ventana.
        input.kind === 'request' && !context.evaluation.extemporaneous ? context.semester.window_tier_today : null,
      ],
    );
    const id = Number(rows[0]?.id);
    await insertDays(client, id, context, 'pending');
    return { id, folio, warnings, semesterId: context.semester.id };
  });
  await notify({
    employeeId: input.employeeId,
    requestId: result.id,
    semesterId: result.semesterId,
    kind: 'request_received',
    title: `Recibimos tu ${KIND_LABELS[input.kind].toLowerCase()} ${result.folio}`,
    body: `Recursos Humanos recibio tu ${KIND_LABELS[input.kind].toLowerCase()} de vacaciones con folio ${result.folio}. Te avisaremos cuando la resuelva.`,
  });
  return { id: result.id, folio: result.folio, warnings: result.warnings };
};

/** El colaborador retira su solicitud mientras RH no la resuelve. */
export const cancelOwnRequest = async (requestId: number, employeeId: number, userId: string): Promise<void> => {
  const { rowCount } = await pool.query(
    `UPDATE attendance.vacation_requests
        SET status = 'cancelled', cancelled_at = NOW(), cancelled_by_user_id = $3, updated_at = NOW()
      WHERE id = $1 AND employee_id = $2 AND status = 'submitted'
        AND NOT EXISTS (SELECT 1 FROM attendance.vacation_request_days d WHERE d.request_id = $1 AND d.decision <> 'pending')`,
    [requestId, employeeId, userId],
  );
  if (!rowCount) conflict('Solo se puede retirar una solicitud que RH aun no empieza a resolver.');
};

export interface AuthorityInput {
  employeeId: number;
  kind: 'authority_move' | 'direct_assignment';
  addDays: string[];
  removeDays: string[];
  reason: string;
  userId: string;
}

/** Movimiento por autoridad o asignacion directa de RH: se registra y se aplica al momento. */
export const applyAuthorityAction = async (input: AuthorityInput): Promise<SubmitResult> => {
  const reason = input.reason.trim();
  if (reason.length < 5) invalid('Escribe el motivo (minimo 5 caracteres).');
  const ranges: AffectedRange[] = [];
  const result = await withTransaction(async (client) => {
    await lockEmployee(client, input.employeeId);
    const context = await evaluateEmployeeDraft({ employeeId: input.employeeId, kind: input.kind, addDays: input.addDays, removeDays: input.removeDays }, client);
    if (!context.profile.is_active) invalid('El colaborador esta dado de baja.');
    failOnErrors(context);
    const folio = await nextFolio(client);
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO attendance.vacation_requests
         (folio, employee_id, semester_id, kind, status, submitted_by_user_id, reason, requested_days, approved_days,
          evaluation, resolved_by_user_id, resolved_at, resolution_notes)
       VALUES ($1, $2, $3, $4, 'applied', $5, $6, $7, $7, $8, $5, NOW(), $6)
       RETURNING id::text`,
      [folio, input.employeeId, context.semester.id, input.kind, input.userId, reason, context.evaluation.net_days, JSON.stringify(evaluationSnapshot(context))],
    );
    const id = Number(rows[0]?.id);
    await insertDays(client, id, context, 'approved');
    const removed = await removeVacationDays(client, input.employeeId, input.removeDays, input.userId, folio);
    if (removed) ranges.push(removed);
    const types = await loadTypeIds(client);
    const addDates = context.evaluation.days.filter((day) => day.operation === 'add').map((day) => day.date);
    await createVacationIncidents(client, {
      employeeId: input.employeeId, requestId: id, typeId: types.vacation, dates: addDates, userId: input.userId,
      reason: folio, notes: `${KIND_LABELS[input.kind]}: ${reason}`,
    });
    if (addDates.length) ranges.push({ employeeId: input.employeeId, from: addDates[0]!, to: addDates[addDates.length - 1]! });
    return { id, folio, warnings: context.evaluation.warnings, semesterId: context.semester.id, addDates, removeDays: input.removeDays };
  });
  await applyEffects(ranges);
  const describe = (dates: string[]) => dates.map((date) => date.split('-').reverse().join('/')).join(', ');
  await notify({
    employeeId: input.employeeId,
    requestId: result.id,
    semesterId: result.semesterId,
    kind: input.kind,
    title: input.kind === 'direct_assignment' ? `RH te asignó vacaciones (${result.folio})` : `RH movió tus vacaciones (${result.folio})`,
    body:
      (input.kind === 'direct_assignment'
        ? `Como no enviaste tu solicitud en la ventana, Recursos Humanos te asignó vacaciones: ${describe(result.addDates)}.`
        : `Recursos Humanos movió tus vacaciones por necesidad del servicio.` +
          (result.removeDays.length ? ` Se quitan: ${describe(result.removeDays)}.` : '') +
          (result.addDates.length ? ` Nuevas fechas: ${describe(result.addDates)}.` : '')) +
      ` Motivo: ${reason}. Este aviso queda registrado como recibido al abrirlo en la aplicación.`,
  });
  return { id: result.id, folio: result.folio, warnings: result.warnings };
};

/** Firma grafica guardada de una solicitud (ruta), para el PDF y la vista de RH. */
export const getRequestSignaturePath = async (requestId: number): Promise<string | null> => {
  const { rows } = await pool.query<{ path: string | null }>(
    'SELECT employee_signature_path AS path FROM attendance.vacation_requests WHERE id = $1',
    [requestId],
  );
  if (!rows[0]) return notFound('Solicitud no encontrada.');
  return rows[0].path;
};
