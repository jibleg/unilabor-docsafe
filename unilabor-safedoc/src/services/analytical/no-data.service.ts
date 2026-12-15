import pool from '../../config/db';
import type { RegisterNoDataInput } from '../../schemas/analytical/no-data.schema';
import { conflict, forbidden, invalid, notFound } from './analytical-errors';
import { auditAnalytical, monthToDate } from './analytical-shared';
import { assertMonthNotFuture, assignedIds, canManageAll, loadLockedIds } from './capture-guards';
import { assertCaptureOpen } from './capture-window.service';

/**
 * Mes sin datos con justificacion: un analito-sucursal no tuvo resultados de
 * control un mes por una causa ajena a la captura (equipo fuera de servicio,
 * sin material de control o reactivo...). El hueco queda explicado, el cierre
 * mensual del area cuenta ese analito como resuelto y el recordatorio de captura
 * no insiste. Solo se registra si el mes no tiene niveles capturados; es
 * evidencia: no se borra, se anula con motivo (por ejemplo, si llegan los datos).
 */

export const NO_DATA_REASONS = {
  EQUIPMENT_DOWN: 'Equipo fuera de servicio',
  NO_CONTROL_MATERIAL: 'Sin material de control',
  NO_REAGENT: 'Sin reactivo',
  OTHER: 'Otro motivo',
} as const;
export type NoDataReason = keyof typeof NO_DATA_REASONS;

export interface NoDataRecord {
  id: number;
  reason: NoDataReason;
  reason_label: string;
  explanation: string;
  asset_label: string | null;
  recorded_by_name: string | null;
  recorded_at: string;
}

/** Justificaciones vigentes de los analitos-sucursal en los meses indicados. */
export const loadNoDataMonths = async (
  ids: number[],
  monthDates: string[],
): Promise<Array<NoDataRecord & { branch_analyte_id: number; month: string }>> => {
  if (!ids.length || !monthDates.length) return [];
  const { rows } = await pool.query<NoDataRecord & { branch_analyte_id: number; month: string }>(
    `SELECT n.id::int AS id, n.branch_analyte_id::int AS branch_analyte_id, to_char(n.period_month, 'YYYY-MM') AS month,
            n.reason, n.explanation, NULLIF(CONCAT_WS(' · ', a.asset_code, a.name, a.model), '') AS asset_label,
            u.full_name AS recorded_by_name, n.recorded_at
       FROM analytical.no_data_months n
       LEFT JOIN public.helpdesk_assets a ON a.id = n.asset_id
       LEFT JOIN public.users u ON u.id = n.recorded_by_user_id
      WHERE n.voided_at IS NULL AND n.branch_analyte_id = ANY($1::bigint[]) AND n.period_month = ANY($2::date[])`,
    [ids, monthDates],
  );
  return rows.map((row) => ({ ...row, reason_label: NO_DATA_REASONS[row.reason] ?? row.reason }));
};

/** El usuario puede justificar (o anular) estos analitos: los administra o es su quimico asignado. */
const assertCanJustify = async (userId: string, ids: number[]) => {
  if (await canManageAll(userId)) return;
  const own = await assignedIds(userId, ids);
  const missing = ids.filter((id) => !own.has(id));
  if (missing.length) forbidden('Solo puede justificar los analitos que tiene asignados.');
};

/** Registra el mes sin datos de uno o varios analitos de la sucursal (todo o nada). */
export const registerNoData = async (userId: string, input: RegisterNoDataInput): Promise<{ registered: number }> => {
  assertMonthNotFuture(input.month);
  const monthDate = monthToDate(input.month);
  const ids = [...new Set(input.branch_analyte_ids)];
  const { rows: found } = await pool.query<{ id: number; name: string; is_active: boolean; captured: number; justified: boolean }>(
    `SELECT ba.id::int AS id, a.name, ba.is_active,
            (SELECT COUNT(*)::int FROM analytical.level_results r WHERE r.branch_analyte_id = ba.id AND r.period_month = $3::date) AS captured,
            EXISTS (SELECT 1 FROM analytical.no_data_months n
                     WHERE n.branch_analyte_id = ba.id AND n.period_month = $3::date AND n.voided_at IS NULL) AS justified
       FROM analytical.branch_analytes ba JOIN analytical.analytes a ON a.id = ba.analyte_id
      WHERE ba.branch_id = $1 AND ba.id = ANY($2::bigint[])`,
    [input.branch_id, ids, monthDate],
  );
  if (found.length !== ids.length) notFound('Algún analito no está asignado a esta sucursal.');
  const inactive = found.filter((r) => !r.is_active).map((r) => r.name);
  if (inactive.length) invalid(`Dados de baja en la sucursal: ${inactive.join(', ')}.`);
  const captured = found.filter((r) => r.captured > 0).map((r) => r.name);
  if (captured.length) {
    invalid(`Ya tienen niveles capturados ese mes: ${captured.join(', ')}. Un mes con datos no se registra como «sin datos».`);
  }
  const justified = found.filter((r) => r.justified).map((r) => r.name);
  if (justified.length) conflict(`Ya están registrados sin datos ese mes: ${justified.join(', ')}.`);
  await assertCanJustify(userId, ids);
  if ((await loadLockedIds(ids, monthDate)).size) {
    conflict('El registro de este mes y área está en firma o cerrado; pida a quien autoriza que lo reabra.');
  }
  await assertCaptureOpen(ids, input.month);

  const client = await pool.connect();
  const created: number[] = [];
  try {
    await client.query('BEGIN');
    for (const id of ids) {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO analytical.no_data_months (branch_analyte_id, period_month, reason, explanation, asset_id, recorded_by_user_id)
         VALUES ($1, $2::date, $3, $4, $5, $6) RETURNING id::int AS id`,
        [id, monthDate, input.reason, input.explanation, input.asset_id ?? null, userId],
      );
      created.push(rows[0]!.id);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  await Promise.all(
    ids.map((id, i) =>
      auditAnalytical(userId, 'analytical_no_data_registered', 'analytical_branch_analyte', id, {
        month: input.month,
        no_data_id: created[i],
        reason: input.reason,
        explanation: input.explanation,
        asset_id: input.asset_id ?? null,
      }),
    ),
  );
  return { registered: created.length };
};

/** Anula una justificacion vigente (queda en la base con quien, cuando y por que). */
export const voidNoData = async (userId: string, noDataId: number, reason: string): Promise<{ branch_analyte_id: number; month: string }> => {
  const { rows } = await pool.query<{ branch_analyte_id: number; month: string; voided: boolean }>(
    `SELECT branch_analyte_id::int AS branch_analyte_id, to_char(period_month, 'YYYY-MM') AS month, voided_at IS NOT NULL AS voided
       FROM analytical.no_data_months WHERE id = $1`,
    [noDataId],
  );
  const record = rows[0] ?? notFound('Justificación no encontrada.');
  if (record.voided) conflict('La justificación ya estaba anulada.');
  await assertCanJustify(userId, [record.branch_analyte_id]);
  if ((await loadLockedIds([record.branch_analyte_id], monthToDate(record.month))).size) {
    conflict('El registro de este mes y área está en firma o cerrado; pida a quien autoriza que lo reabra.');
  }
  await assertCaptureOpen([record.branch_analyte_id], record.month);
  await pool.query(
    `UPDATE analytical.no_data_months SET voided_at = NOW(), voided_by_user_id = $2, void_reason = $3
      WHERE id = $1 AND voided_at IS NULL`,
    [noDataId, userId, reason],
  );
  await auditAnalytical(userId, 'analytical_no_data_voided', 'analytical_branch_analyte', record.branch_analyte_id, {
    month: record.month,
    no_data_id: noDataId,
    reason,
  });
  return { branch_analyte_id: record.branch_analyte_id, month: record.month };
};
