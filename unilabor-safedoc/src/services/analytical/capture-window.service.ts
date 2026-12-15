import pool from '../../config/db';
import type { OpenExtensionsInput, SetCaptureWindowsInput, WindowRule } from '../../schemas/analytical/capture-window.schema';
import { conflict, invalid, notFound } from './analytical-errors';
import { auditAnalytical, monthNameEs, monthToDate } from './analytical-shared';
import { assertMonthNotFuture, loadLockedIds } from './capture-guards';
import { instantLabel, localToInstant, windowStatus, type ExtensionInfo, type WindowStatus } from './capture-window.rules';

/**
 * Periodo de captura por analito-sucursal y aperturas extraordinarias. El
 * periodo obliga a todos, tambien a quien administra el catalogo: fuera de el
 * solo se captura con una apertura, que queda registrada con su motivo.
 */

/** Una apertura extraordinaria no puede durar mas que esto. */
const MAX_EXTENSION_DAYS = 31;

const RULE_COLUMNS = `w.schedule_mode, w.open_day::int AS open_day, to_char(w.open_time, 'HH24:MI') AS open_time,
            w.close_day::int AS close_day, to_char(w.close_time, 'HH24:MI') AS close_time`;

interface RuleRow extends WindowRule {
  id: number;
}
interface ExtensionRow extends ExtensionInfo {
  branch_analyte_id: number;
}

const loadRules = async (ids: number[]): Promise<Map<number, WindowRule>> => {
  const { rows } = await pool.query<RuleRow>(
    `SELECT w.branch_analyte_id::int AS id, ${RULE_COLUMNS}
       FROM analytical.capture_windows w WHERE w.is_active AND w.branch_analyte_id = ANY($1::bigint[])`,
    [ids],
  );
  return new Map(rows.map(({ id, ...rule }) => [id, rule]));
};

const loadLiveExtensions = async (ids: number[], month: string): Promise<Map<number, ExtensionInfo>> => {
  const { rows } = await pool.query<ExtensionRow>(
    `SELECT DISTINCT ON (e.branch_analyte_id) e.branch_analyte_id::int AS branch_analyte_id, e.id::int AS id,
            e.closes_at, e.reason, u.full_name AS opened_by_name
       FROM analytical.capture_extensions e LEFT JOIN public.users u ON u.id = e.opened_by_user_id
      WHERE e.branch_analyte_id = ANY($1::bigint[]) AND e.period_month = $2::date
        AND e.ended_at IS NULL AND e.closes_at > NOW()
      ORDER BY e.branch_analyte_id, e.closes_at DESC`,
    [ids, monthToDate(month)],
  );
  return new Map(rows.map(({ branch_analyte_id, ...extension }) => [branch_analyte_id, extension]));
};

/** Estado del periodo de cada analito en el mes; los que no tienen periodo no aparecen. */
export const loadWindowStatuses = async (ids: number[], month: string): Promise<Map<number, WindowStatus>> => {
  const out = new Map<number, WindowStatus>();
  if (!ids.length) return out;
  const [rules, extensions] = await Promise.all([loadRules(ids), loadLiveExtensions(ids, month)]);
  const now = new Date();
  for (const [id, rule] of rules) out.set(id, windowStatus(rule, extensions.get(id) ?? null, month, now)!);
  return out;
};

/**
 * Impide capturar (o justificar) fuera del periodo. Devuelve las aperturas
 * extraordinarias usadas, para dejarlas en la bitacora.
 */
export const assertCaptureOpen = async (ids: number[], month: string): Promise<number[]> => {
  const statuses = [...(await loadWindowStatuses(ids, month)).values()];
  const blocked = statuses.find((status) => status.state !== 'OPEN');
  if (blocked) {
    const when =
      blocked.state === 'UPCOMING' ? `abre el ${instantLabel(blocked.opens_at)}` : `cerró el ${instantLabel(blocked.closes_at)}`;
    conflict(`La captura de ${monthNameEs(month)} ${when}; para capturar fuera del periodo pida una apertura extraordinaria.`);
  }
  return statuses.flatMap((status) => (status.extension ? [status.extension.id] : []));
};

export interface CaptureWindowItem {
  branch_analyte_id: number;
  analyte_name: string;
  area_name: string;
  asset_label: string | null;
  rule: WindowRule | null;
  status: WindowStatus | null;
  /** El registro del mes esta en firma o cerrado. */
  locked: boolean;
}

/** Analitos activos de la sucursal con su periodo y el estado de la captura del mes. */
export const listCaptureWindows = async (branchId: number, month: string): Promise<CaptureWindowItem[]> => {
  const { rows } = await pool.query<Pick<CaptureWindowItem, 'branch_analyte_id' | 'analyte_name' | 'area_name' | 'asset_label'>>(
    `SELECT ba.id::int AS branch_analyte_id, a.name AS analyte_name, ar.name AS area_name,
            NULLIF(CONCAT_WS(' · ', ast.asset_code, ast.name, ast.model), '') AS asset_label
       FROM analytical.branch_analytes ba
       JOIN analytical.analytes a ON a.id = ba.analyte_id
       JOIN analytical.areas ar ON ar.id = a.area_id
       LEFT JOIN public.helpdesk_assets ast ON ast.id = ba.asset_id
      WHERE ba.branch_id = $1 AND ba.is_active
      ORDER BY ar.sort_order, a.name, asset_label NULLS FIRST`,
    [branchId],
  );
  const ids = rows.map((row) => row.branch_analyte_id);
  const [rules, statuses, locked] = await Promise.all([
    loadRules(ids),
    loadWindowStatuses(ids, month),
    loadLockedIds(ids, monthToDate(month)),
  ]);
  return rows.map((row) => ({
    ...row,
    rule: rules.get(row.branch_analyte_id) ?? null,
    status: statuses.get(row.branch_analyte_id) ?? null,
    locked: locked.has(row.branch_analyte_id),
  }));
};

const assertBranchAnalytes = async (ids: number[]) => {
  const { rows } = await pool.query<{ found: number }>(
    'SELECT COUNT(*)::int AS found FROM analytical.branch_analytes WHERE is_active AND id = ANY($1::bigint[])',
    [ids],
  );
  if (rows[0]!.found !== ids.length) notFound('Algún analito no está activo en la sucursal.');
};

/** Define (o quita, con `window: null`) el periodo de uno o varios analitos. */
export const setCaptureWindows = async (userId: string, input: SetCaptureWindowsInput): Promise<{ updated: number }> => {
  const ids = [...new Set(input.branch_analyte_ids)];
  await assertBranchAnalytes(ids);
  const before = await loadRules(ids);
  const rule = input.window;
  if (rule) {
    await pool.query(
      `INSERT INTO analytical.capture_windows
         (branch_analyte_id, open_day, open_time, close_day, close_time, updated_by_user_id, schedule_mode)
       SELECT id, $2, $3::time, $4, $5::time, $6, $7 FROM unnest($1::bigint[]) AS id
       ON CONFLICT (branch_analyte_id) DO UPDATE
         SET open_day = EXCLUDED.open_day, open_time = EXCLUDED.open_time, close_day = EXCLUDED.close_day,
             close_time = EXCLUDED.close_time, schedule_mode = EXCLUDED.schedule_mode, is_active = TRUE,
             updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = NOW()`,
      [ids, rule.open_day, rule.open_time, rule.close_day, rule.close_time, userId, rule.schedule_mode],
    );
  } else {
    await pool.query(
      `UPDATE analytical.capture_windows SET is_active = FALSE, updated_by_user_id = $2, updated_at = NOW()
        WHERE is_active AND branch_analyte_id = ANY($1::bigint[])`,
      [ids, userId],
    );
  }
  await Promise.all(
    ids.map((id) =>
      auditAnalytical(userId, 'analytical_capture_window_set', 'analytical_branch_analyte', id, {
        before: before.get(id) ?? null,
        after: rule,
      }),
    ),
  );
  return { updated: ids.length };
};

/** Abre la captura de un mes fuera de su periodo, con motivo y fecha limite (todo o nada). */
export const openExtensions = async (userId: string, input: OpenExtensionsInput): Promise<{ opened: number }> => {
  assertMonthNotFuture(input.month);
  const ids = [...new Set(input.branch_analyte_ids)];
  const closesAt = localToInstant(input.close_date, input.close_time);
  const now = Date.now();
  if (closesAt.getTime() <= now) invalid('La fecha límite debe ser posterior a este momento.');
  if (closesAt.getTime() > now + MAX_EXTENSION_DAYS * 86_400_000) {
    invalid(`La apertura extraordinaria puede durar hasta ${MAX_EXTENSION_DAYS} días.`);
  }
  await assertBranchAnalytes(ids);
  const [statuses, locked] = await Promise.all([
    loadWindowStatuses(ids, input.month),
    loadLockedIds(ids, monthToDate(input.month)),
  ]);
  if (locked.size) conflict('El registro de este mes y área está en firma o cerrado; primero debe reabrirse en «Cierre mensual».');
  if (ids.some((id) => (statuses.get(id)?.state ?? 'OPEN') === 'OPEN')) {
    conflict('Algún analito ya tiene abierta la captura de ese mes; quítelo de la selección.');
  }
  const { rows } = await pool.query<{ id: number; branch_analyte_id: number }>(
    `INSERT INTO analytical.capture_extensions (branch_analyte_id, period_month, reason, opened_by_user_id, closes_at)
     SELECT id, $2::date, $3, $4, $5 FROM unnest($1::bigint[]) AS id
     RETURNING id::int AS id, branch_analyte_id::int AS branch_analyte_id`,
    [ids, monthToDate(input.month), input.reason, userId, closesAt],
  );
  await Promise.all(
    rows.map((row) =>
      auditAnalytical(userId, 'analytical_capture_extension_opened', 'analytical_branch_analyte', row.branch_analyte_id, {
        extension_id: row.id,
        month: input.month,
        closes_at: closesAt.toISOString(),
        reason: input.reason,
      }),
    ),
  );
  return { opened: rows.length };
};

/** Cierra antes de tiempo una apertura extraordinaria (queda registrada). */
export const endExtension = async (userId: string, extensionId: number): Promise<{ ended: true }> => {
  const { rows } = await pool.query<{ branch_analyte_id: number; month: string }>(
    `UPDATE analytical.capture_extensions SET ended_at = NOW(), ended_by_user_id = $2
      WHERE id = $1 AND ended_at IS NULL AND closes_at > NOW()
      RETURNING branch_analyte_id::int AS branch_analyte_id, to_char(period_month, 'YYYY-MM') AS month`,
    [extensionId, userId],
  );
  const ended = rows[0] ?? conflict('Esa apertura ya no está vigente.');
  await auditAnalytical(userId, 'analytical_capture_extension_ended', 'analytical_branch_analyte', ended.branch_analyte_id, {
    extension_id: extensionId,
    month: ended.month,
  });
  return { ended: true };
};
