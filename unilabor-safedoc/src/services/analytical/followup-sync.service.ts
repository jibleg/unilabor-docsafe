import type { PoolClient } from 'pg';
import pool from '../../config/db';
import { monthToDate, shiftMonth } from './analytical-shared';
import { evaluateBranchAnalyte } from './capture.service';
import type { AlertCode, PerformanceAlert } from './performance-calc';
import { notifyFollowupsOpened } from './notify.service';
import { getTrendSettings } from './trend-settings.service';

/**
 * Convierte las alertas calculadas de cada mes en seguimientos (etapa 4).
 * Nivel fuera de criterio -> ficha de incumplimiento; el resto -> revision.
 *
 * Idempotente. Nunca borra: si una alerta deja de aplicar (se corrigio la
 * captura), su seguimiento abierto o enviado se ANULA con motivo; si vuelve a
 * aplicar, se reabre. Los cerrados no se tocan.
 */

export type FollowupKind = 'NONCONFORMITY' | 'REVIEW';
export const kindForAlert = (code: AlertCode): FollowupKind => (code === 'LEVEL_OUT' ? 'NONCONFORMITY' : 'REVIEW');

export interface SyncOutcome {
  created: number;
  reopened: number;
  refreshed: number;
  voided: number;
}

/** Resultado con los seguimientos que quedaron abiertos de nuevo (nuevos o reabiertos), para avisar. */
export type SyncResult = SyncOutcome & { opened_ids: number[] };

interface ExistingRow {
  id: number;
  alert_code: AlertCode;
  level: number | null;
  status: 'OPEN' | 'SUBMITTED' | 'CLOSED' | 'VOIDED';
  alert_message: string;
}

const keyOf = (code: string, level: number | null) => `${code}|${level ?? 0}`;
const detailOf = (alert: PerformanceAlert) =>
  alert.westgard || alert.trend ? JSON.stringify({ westgard: alert.westgard, trend: alert.trend }) : null;

export const VOID_REASON_GONE = 'La alerta ya no aplica: se corrigió la captura del mes o de un mes previo.';

const event = (client: PoolClient, followupId: number, name: string, note: string | null, userId: string | null) =>
  client.query('INSERT INTO analytical.followup_events (followup_id, event, note, user_id) VALUES ($1, $2, $3, $4)', [
    followupId,
    name,
    note,
    userId,
  ]);

const syncMonth = async (
  client: PoolClient,
  params: { branchAnalyteId: number; month: string; alerts: PerformanceAlert[]; userId: string | null },
  outcome: SyncResult,
) => {
  const { branchAnalyteId, month, alerts, userId } = params;
  const { rows: existing } = await client.query<ExistingRow>(
    `SELECT id::int AS id, alert_code, level::int AS level, status, alert_message
       FROM analytical.followups WHERE branch_analyte_id = $1 AND period_month = $2::date FOR UPDATE`,
    [branchAnalyteId, monthToDate(month)],
  );
  const byKey = new Map(existing.map((row) => [keyOf(row.alert_code, row.level), row]));
  const wanted = new Set<string>();

  for (const alert of alerts) {
    const key = keyOf(alert.code, alert.level);
    wanted.add(key);
    const row = byKey.get(key);
    if (!row) {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO analytical.followups
           (branch_analyte_id, period_month, alert_code, level, kind, alert_message, alert_detail, updated_by_user_id)
         VALUES ($1, $2::date, $3, $4, $5, $6, $7::jsonb, $8) RETURNING id::int AS id`,
        [
          branchAnalyteId,
          monthToDate(month),
          alert.code,
          alert.level,
          kindForAlert(alert.code),
          alert.message,
          detailOf(alert),
          userId,
        ],
      );
      await event(client, rows[0]!.id, 'CREATED', alert.message, userId);
      outcome.created += 1;
      outcome.opened_ids.push(rows[0]!.id);
    } else if (row.status === 'VOIDED') {
      await client.query(
        `UPDATE analytical.followups
            SET status = 'OPEN', void_reason = NULL, alert_message = $2, alert_detail = $3::jsonb,
                updated_by_user_id = $4, updated_at = NOW()
          WHERE id = $1`,
        [row.id, alert.message, detailOf(alert), userId],
      );
      await event(client, row.id, 'REOPENED', `La alerta volvió a aplicar: ${alert.message}`, userId);
      outcome.reopened += 1;
      outcome.opened_ids.push(row.id);
    } else if (row.status === 'OPEN' && row.alert_message !== alert.message) {
      // Aun sin enviar: se actualiza la copia de la alerta (cambiaron los datos del mes).
      await client.query(
        `UPDATE analytical.followups SET alert_message = $2, alert_detail = $3::jsonb, updated_by_user_id = $4, updated_at = NOW()
          WHERE id = $1`,
        [row.id, alert.message, detailOf(alert), userId],
      );
      await event(client, row.id, 'UPDATED', `Alerta recalculada: ${alert.message}`, userId);
      outcome.refreshed += 1;
    }
  }

  for (const row of existing) {
    if (wanted.has(keyOf(row.alert_code, row.level)) || (row.status !== 'OPEN' && row.status !== 'SUBMITTED')) continue;
    await client.query(
      `UPDATE analytical.followups SET status = 'VOIDED', void_reason = $2, updated_by_user_id = $3, updated_at = NOW()
        WHERE id = $1`,
      [row.id, VOID_REASON_GONE, userId],
    );
    await event(client, row.id, 'VOIDED', VOID_REASON_GONE, userId);
    outcome.voided += 1;
  }
};

/** Sincroniza los meses indicados de un analito-sucursal (AAAA-MM). */
export const syncFollowups = async (
  branchAnalyteId: number,
  months: string[],
  userId: string | null,
): Promise<SyncResult> => {
  const outcome: SyncResult = { created: 0, reopened: 0, refreshed: 0, voided: 0, opened_ids: [] };
  const items = await evaluateBranchAnalyte(branchAnalyteId, months);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const month of months) {
      const alerts = items.get(month)?.performance?.alerts ?? [];
      await syncMonth(client, { branchAnalyteId, month, alerts, userId }, outcome);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  return outcome;
};

/**
 * Meses afectados al guardar el mes M: el propio M, M+1 (regla del mes previo)
 * y los siguientes que caen en la ventana de tendencia; nunca meses futuros.
 */
export const affectedMonths = async (month: string): Promise<string[]> => {
  const { consecutive_months } = await getTrendSettings();
  const current = new Date().toISOString().slice(0, 7);
  const span = Math.max(consecutive_months - 1, 1);
  return Array.from({ length: span + 1 }, (_, i) => shiftMonth(month, i)).filter((m) => m <= current);
};

/** Todos los meses capturados de un analito-sucursal (respaldo / carga inicial). */
export const capturedMonths = async (branchAnalyteId: number): Promise<string[]> => {
  const { rows } = await pool.query<{ month: string }>(
    `SELECT DISTINCT to_char(period_month, 'YYYY-MM') AS month FROM analytical.level_results
      WHERE branch_analyte_id = $1 ORDER BY 1`,
    [branchAnalyteId],
  );
  return rows.map((r) => r.month);
};

/**
 * Tras guardar una captura: sincroniza el mes y los que dependen de el. Un fallo
 * aqui no deshace la captura (ya guardada); se registra y se repara con el
 * script sync-analytical-followups.
 */
export const syncAfterCapture = async (branchAnalyteId: number, month: string, userId: string) => {
  try {
    const result = await syncFollowups(branchAnalyteId, await affectedMonths(month), userId);
    // Aviso al quimico asignado (no a quien capturo: ya lo ve en pantalla).
    if (result.opened_ids.length) void notifyFollowupsOpened(result.opened_ids, userId);
    return result;
  } catch (error) {
    console.error('[analytical] No se pudo sincronizar el seguimiento tras la captura:', error);
    return null;
  }
};
