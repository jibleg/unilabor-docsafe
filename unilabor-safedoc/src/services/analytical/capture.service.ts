import type { PoolClient } from 'pg';
import pool from '../../config/db';
import type { LevelCaptureInput, MeanSource, SaveCaptureInput } from '../../schemas/analytical/capture.schema';
import { conflict, invalid, notFound } from './analytical-errors';
import { auditAnalytical, monthNameEs, monthToDate, shiftMonth } from './analytical-shared';
import { assertMonthNotFuture, canManageAll, loadLockedIds } from './capture-guards';
import type { WindowStatus } from './capture-window.rules';
import { assertCaptureOpen, loadWindowStatuses } from './capture-window.service';
import { loadNoDataMonths, type NoDataRecord } from './no-data.service';
import { computeAnalyte, computeLevel, formatRule, type AnalytePerformance, type LimitValues, type WestgardRule } from './performance-calc';
import { trendAlerts, type MonthLevels, type TrendSettings } from './performance-trend';
import { getTrendSettings } from './trend-settings.service';
import { findPolicyForMonth, loadPoliciesById, policyLabel, tiersFor, type WestgardPolicy } from './westgard.service';

/**
 * Captura mensual por nivel y evaluacion. Un quimico captura solo los analitos
 * que tiene asignados; quien administra el catalogo puede capturar cualquiera.
 */

/** ANA-PRC-003 p. 37: con menos de 100 datos el grupo par mensual no es la fuente indicada. */
export const MIN_PEER_GROUP_N = 100;

export interface SavedLevel {
  level: number;
  cv: number;
  mean: number;
  group_mean: number;
  mean_source: MeanSource;
  group_n: number | null;
  lot: string | null;
  notes: string | null;
  captured_by_name: string | null;
  updated_at: string;
  change_count: number;
}

export interface SheetLimit extends LimitValues {
  limit_id: number;
  source_name: string;
  valid_from: string;
}

/**
 * Regla de control que sale del mes: se configura en el control diario a partir
 * del mes siguiente. `previous` es la regla del mes anterior (si se capturo).
 */
export interface ControlRuleContext {
  policy_id: number;
  policy_label: string;
  /** AAAA-MM */
  applies_from: string;
  previous: (WestgardRule & { month: string }) | null;
  changed: boolean;
}

/** Seguimiento abierto o cerrado de una alerta del mes (los anulados no se listan). */
export interface FollowupBrief {
  id: number;
  alert_code: string;
  level: number | null;
  kind: 'NONCONFORMITY' | 'REVIEW';
  status: 'OPEN' | 'SUBMITTED' | 'CLOSED';
}

export interface SheetItem {
  branch_analyte_id: number;
  analyte_name: string;
  area_name: string;
  measurement_unit: string | null;
  level_count: number;
  asset_label: string | null;
  is_active: boolean;
  analysts: string[];
  /** Limite con el que se evaluo (copia guardada) o, sin captura, el vigente ese mes. */
  limit: SheetLimit | null;
  levels: SavedLevel[];
  status: 'missing' | 'partial' | 'complete';
  performance: AnalytePerformance | null;
  control: ControlRuleContext | null;
  warnings: string[];
  followups: FollowupBrief[];
  /** El ANA-REG-053 de su area ese mes esta en firma o cerrado: no se captura. */
  locked: boolean;
  /** Periodo de captura del mes; null = sin restriccion de fechas. */
  window: WindowStatus | null;
  /** Mes registrado sin datos, con su justificacion (vigente). */
  no_data: NoDataRecord | null;
}

export interface CaptureBranch {
  id: number;
  name: string;
  analyte_count: number;
}

/** Sucursales en las que el usuario puede capturar (todas si administra el catalogo). */
export const listCaptureBranches = async (userId: string): Promise<CaptureBranch[]> => {
  const all = await canManageAll(userId);
  const { rows } = await pool.query<CaptureBranch>(
    `SELECT u.id::int AS id, u.name, COUNT(ba.id)::int AS analyte_count
       FROM analytical.branch_analytes ba
       JOIN public.helpdesk_asset_units u ON u.id = ba.branch_id
      WHERE ba.is_active
        AND ($2::boolean OR EXISTS (
              SELECT 1 FROM analytical.branch_analyte_analysts aa
               WHERE aa.branch_analyte_id = ba.id AND aa.user_id = $1 AND aa.revoked_at IS NULL))
      GROUP BY u.id, u.name, u.sort_order
      ORDER BY u.sort_order, u.name`,
    [userId, all],
  );
  return rows;
};

interface BaseRow {
  branch_analyte_id: number;
  analyte_name: string;
  area_name: string;
  measurement_unit: string | null;
  level_count: number;
  asset_label: string | null;
  is_active: boolean;
  analysts: string[];
  current_limit: SheetLimit | null;
}

/**
 * Analitos de la sucursal con el limite vigente en el mes. `onlyUserId` limita
 * a los asignados a ese quimico; `includeInactive` agrega los dados de baja que
 * tengan captura ese mes (para no perder resultados en el reporte).
 */
const loadBaseRows = async (
  branchId: number,
  monthDate: string,
  options: { onlyUserId?: string; branchAnalyteId?: number },
): Promise<BaseRow[]> => {
  const { rows } = await pool.query<BaseRow>(
    `SELECT ba.id::int AS branch_analyte_id, a.name AS analyte_name, ar.name AS area_name,
            a.measurement_unit, a.level_count::int AS level_count,
            NULLIF(CONCAT_WS(' · ', ast.asset_code, ast.name, ast.model), '') AS asset_label,
            ba.is_active,
            COALESCE((SELECT array_agg(us.full_name ORDER BY us.full_name)
                        FROM analytical.branch_analyte_analysts aa JOIN public.users us ON us.id = aa.user_id
                       WHERE aa.branch_analyte_id = ba.id AND aa.revoked_at IS NULL), '{}') AS analysts,
            lim.limit_json AS current_limit
       FROM analytical.branch_analytes ba
       JOIN analytical.analytes a ON a.id = ba.analyte_id
       JOIN analytical.areas ar ON ar.id = a.area_id
       LEFT JOIN public.helpdesk_assets ast ON ast.id = ba.asset_id
       LEFT JOIN LATERAL (
         SELECT json_build_object('limit_id', l.id, 'source_name', s.name, 'valid_from', to_char(l.valid_from, 'YYYY-MM'),
                                  'allowable_cv', l.allowable_cv::float8, 'allowable_bias', l.allowable_bias::float8,
                                  'allowable_te', l.allowable_te::float8) AS limit_json
           FROM analytical.branch_analyte_limits l JOIN analytical.spec_sources s ON s.id = l.source_id
          WHERE l.branch_analyte_id = ba.id AND l.valid_from <= $2::date
          ORDER BY l.valid_from DESC LIMIT 1
       ) lim ON TRUE
      WHERE ba.branch_id = $1
        AND ($4::bigint IS NULL OR ba.id = $4)
        AND (ba.is_active OR EXISTS (SELECT 1 FROM analytical.level_results r
                                      WHERE r.branch_analyte_id = ba.id AND r.period_month = $2::date))
        AND ($3::uuid IS NULL OR EXISTS (
              SELECT 1 FROM analytical.branch_analyte_analysts aa
               WHERE aa.branch_analyte_id = ba.id AND aa.user_id = $3 AND aa.revoked_at IS NULL))
      ORDER BY ar.sort_order, a.name, asset_label NULLS FIRST`,
    [branchId, monthDate, options.onlyUserId ?? null, options.branchAnalyteId ?? null],
  );
  return rows;
};

interface ResultRow extends SavedLevel {
  branch_analyte_id: number;
  /** AAAA-MM */
  period_month: string;
  westgard_policy_id: number;
  limit_id: number;
  source_name: string;
  allowable_cv: number | null;
  allowable_bias: number | null;
  allowable_te: number;
  valid_from: string;
}

const loadResults = async (ids: number[], monthDates: string[]): Promise<ResultRow[]> => {
  if (!ids.length) return [];
  const { rows } = await pool.query<ResultRow>(
    `SELECT r.branch_analyte_id::int AS branch_analyte_id, to_char(r.period_month, 'YYYY-MM') AS period_month,
            r.westgard_policy_id::int AS westgard_policy_id, r.level::int AS level, r.cv::float8 AS cv,
            r.mean_value::float8 AS mean, r.group_mean::float8 AS group_mean, r.mean_source, r.group_n,
            r.lot, r.notes, us.full_name AS captured_by_name, r.updated_at,
            (SELECT COUNT(*)::int FROM analytical.level_result_changes c WHERE c.level_result_id = r.id) AS change_count,
            r.limit_id::int AS limit_id, r.source_name, r.allowable_cv::float8 AS allowable_cv,
            r.allowable_bias::float8 AS allowable_bias, r.allowable_te::float8 AS allowable_te,
            to_char(l.valid_from, 'YYYY-MM') AS valid_from
       FROM analytical.level_results r
       JOIN analytical.branch_analyte_limits l ON l.id = r.limit_id
       LEFT JOIN public.users us ON us.id = COALESCE(r.updated_by_user_id, r.captured_by_user_id)
      WHERE r.branch_analyte_id = ANY($1::bigint[]) AND r.period_month = ANY($2::date[])
      ORDER BY r.level`,
    [ids, monthDates],
  );
  return rows;
};

const limitOf = (row: ResultRow): SheetLimit => ({
  limit_id: row.limit_id,
  source_name: row.source_name,
  valid_from: row.valid_from,
  allowable_cv: row.allowable_cv,
  allowable_bias: row.allowable_bias,
  allowable_te: row.allowable_te,
});

const toSavedLevel = ({
  branch_analyte_id: _b,
  period_month: _p,
  westgard_policy_id: _w,
  limit_id: _l,
  source_name: _s,
  allowable_cv: _c,
  allowable_bias: _bi,
  allowable_te: _t,
  valid_from: _v,
  ...level
}: ResultRow): SavedLevel => level;

/** Evalua un mes ya capturado con el limite y la version de reglas que guardo. */
const evaluateSaved = (results: ResultRow[], levelCount: number, policies: Map<number, WestgardPolicy>) => {
  const snapshot = results[0];
  const policy = snapshot ? policies.get(snapshot.westgard_policy_id) : undefined;
  if (!snapshot || !policy) return null;
  return { policy, performance: computeAnalyte(results.map(toSavedLevel), limitOf(snapshot), tiersFor(policy, levelCount)) };
};

interface SheetContext {
  /** AAAA-MM del mes de la hoja */
  month: string;
  results: ResultRow[];
  /** Meses anteriores del mismo analito (para la regla del mes previo y la tendencia). */
  earlier: ResultRow[];
  policies: Map<number, WestgardPolicy>;
  trend: TrendSettings;
  followups: FollowupBrief[];
  locked: boolean;
  window: WindowStatus | null;
  noData: NoDataRecord | null;
}

/** Niveles evaluados de cada mes anterior con el limite que se guardo ese mes. */
const earlierMonths = (rows: ResultRow[]): MonthLevels[] => {
  const byMonth = new Map<string, ResultRow[]>();
  for (const row of rows) byMonth.set(row.period_month, [...(byMonth.get(row.period_month) ?? []), row]);
  return [...byMonth.entries()].map(([month, levels]) => ({
    month,
    levels: levels.map((row) => computeLevel(toSavedLevel(row), limitOf(row))),
  }));
};

/** Arma la hoja: niveles guardados, limite usado, evaluacion, regla de control y avisos. */
const buildSheetItem = (base: BaseRow, ctx: SheetContext): SheetItem => {
  const levels = ctx.results.map(toSavedLevel);
  const limit: SheetLimit | null = ctx.results[0] ? limitOf(ctx.results[0]) : base.current_limit;
  const warnings: string[] = [];
  if (!limit) warnings.push('Sin límite vigente para este mes: no se puede evaluar.');
  if (levels.length && levels.length < base.level_count) {
    warnings.push(`Faltan niveles: ${levels.length} de ${base.level_count} capturados.`);
  }
  for (const level of levels) {
    if (level.mean_source === 'PEER_MONTH' && level.group_n !== null && level.group_n < MIN_PEER_GROUP_N) {
      warnings.push(
        `Nivel ${level.level}: el grupo par mensual tiene ${level.group_n} datos (menos de ${MIN_PEER_GROUP_N}); corresponde la media par acumulada de 6 meses (ANA-PRC-003).`,
      );
    }
  }

  const current = evaluateSaved(ctx.results, base.level_count, ctx.policies);
  let control: ControlRuleContext | null = null;
  if (current) {
    const appliesFrom = shiftMonth(ctx.month, 1);
    const previousMonth = shiftMonth(ctx.month, -1);
    const prior = evaluateSaved(
      ctx.earlier.filter((row) => row.period_month === previousMonth),
      base.level_count,
      ctx.policies,
    );
    const previous = prior ? { ...prior.performance.westgard, month: shiftMonth(ctx.month, -1) } : null;
    const rule = current.performance.westgard;
    const changed = Boolean(previous && (previous.rules !== rule.rules || previous.n !== rule.n || previous.r !== rule.r));
    control = { policy_id: current.policy.id, policy_label: policyLabel(current.policy), applies_from: appliesFrom, previous, changed };
    if (changed && previous) {
      current.performance.alerts.push({
        code: 'RULE_CHANGED',
        level: null,
        message: `La regla cambia respecto a ${monthNameEs(previous.month)} (${formatRule(previous)}): configure ${formatRule(rule)} en el control diario a partir de ${monthNameEs(appliesFrom)}.`,
      });
    }
    const history = [...earlierMonths(ctx.earlier), { month: ctx.month, levels: current.performance.levels }];
    current.performance.alerts.push(...trendAlerts(history, ctx.trend));
  }

  return {
    branch_analyte_id: base.branch_analyte_id,
    analyte_name: base.analyte_name,
    area_name: base.area_name,
    measurement_unit: base.measurement_unit,
    level_count: base.level_count,
    asset_label: base.asset_label,
    is_active: base.is_active,
    analysts: base.analysts,
    limit,
    levels,
    status: !levels.length ? 'missing' : levels.length < base.level_count ? 'partial' : 'complete',
    performance: current?.performance ?? null,
    control,
    warnings,
    followups: ctx.followups,
    locked: ctx.locked,
    window: ctx.window,
    no_data: ctx.noData,
  };
};

const loadFollowupBriefs = async (ids: number[], monthDate: string) => {
  if (!ids.length) return [];
  const { rows } = await pool.query<FollowupBrief & { branch_analyte_id: number }>(
    `SELECT id::int AS id, branch_analyte_id::int AS branch_analyte_id, alert_code, level::int AS level, kind, status
       FROM analytical.followups
      WHERE branch_analyte_id = ANY($1::bigint[]) AND period_month = $2::date AND status <> 'VOIDED'
      ORDER BY level NULLS FIRST, alert_code`,
    [ids, monthDate],
  );
  return rows;
};

/** Justificacion vigente del analito (sin las columnas de busqueda). */
const noDataOf = (
  rows: Array<NoDataRecord & { branch_analyte_id: number; month: string }>,
  branchAnalyteId: number,
): NoDataRecord | null => {
  const found = rows.find((row) => row.branch_analyte_id === branchAnalyteId);
  if (!found) return null;
  const { branch_analyte_id: _b, month: _m, ...record } = found;
  return record;
};

/** Evalua el mes de cada analito con los meses previos que piden la regla anterior y la tendencia. */
export const buildSheet = async (bases: BaseRow[], month: string): Promise<SheetItem[]> => {
  const ids = bases.map((b) => b.branch_analyte_id);
  const [trend, followups, locked, windows, noData] = await Promise.all([
    getTrendSettings(),
    loadFollowupBriefs(ids, monthToDate(month)),
    loadLockedIds(ids, monthToDate(month)),
    loadWindowStatuses(ids, month),
    loadNoDataMonths(ids, [monthToDate(month)]),
  ]);
  const lookback = Math.max(trend.consecutive_months - 1, 1);
  const months = Array.from({ length: lookback + 1 }, (_, i) => monthToDate(shiftMonth(month, -i)));
  const results = await loadResults(ids, months);
  const policies = await loadPoliciesById([...new Set(results.map((r) => r.westgard_policy_id))]);
  return bases.map((base) => {
    const own = results.filter((r) => r.branch_analyte_id === base.branch_analyte_id);
    return buildSheetItem(base, {
      month,
      results: own.filter((r) => r.period_month === month),
      earlier: own.filter((r) => r.period_month < month),
      policies,
      trend,
      followups: followups
        .filter((f) => f.branch_analyte_id === base.branch_analyte_id)
        .map(({ branch_analyte_id: _b, ...brief }) => brief),
      locked: locked.has(base.branch_analyte_id),
      window: windows.get(base.branch_analyte_id) ?? null,
      noData: noDataOf(noData, base.branch_analyte_id),
    });
  });
};

/** Hoja de un analito-sucursal en varios meses (para sincronizar seguimientos). */
export const evaluateBranchAnalyte = async (branchAnalyteId: number, months: string[]): Promise<Map<string, SheetItem>> => {
  const { rows } = await pool.query<{ branch_id: number }>(
    'SELECT branch_id::int AS branch_id FROM analytical.branch_analytes WHERE id = $1',
    [branchAnalyteId],
  );
  const out = new Map<string, SheetItem>();
  if (!rows.length) return out;
  for (const month of months) {
    const bases = await loadBaseRows(rows[0]!.branch_id, monthToDate(month), { branchAnalyteId });
    const [item] = bases.length ? await buildSheet(bases, month) : [];
    if (item) out.set(month, item);
  }
  return out;
};

/** Hoja de captura del usuario (sus analitos asignados, o todos si administra). */
export const getCaptureSheet = async (userId: string, branchId: number, month: string): Promise<SheetItem[]> => {
  const all = await canManageAll(userId);
  const monthDate = monthToDate(month);
  const bases = await loadBaseRows(branchId, monthDate, all ? {} : { onlyUserId: userId });
  return buildSheet(bases, month);
};

/** Resultados del mes de toda la sucursal (consulta). */
export const getMonthResults = async (branchId: number, month: string): Promise<SheetItem[]> => {
  const monthDate = monthToDate(month);
  return buildSheet(await loadBaseRows(branchId, monthDate, {}), month);
};

const INPUT_KEYS = ['cv', 'mean', 'group_mean', 'mean_source', 'group_n', 'lot', 'notes'] as const;

const levelValues = (level: LevelCaptureInput) => ({
  cv: level.cv,
  mean: level.mean,
  group_mean: level.group_mean,
  mean_source: level.mean_source,
  group_n: level.group_n ?? null,
  lot: level.lot ?? null,
  notes: level.notes ?? null,
});

const upsertLevel = async (
  client: PoolClient,
  params: {
    branchAnalyteId: number;
    monthDate: string;
    level: LevelCaptureInput;
    limit: SheetLimit;
    policyId: number;
    userId: string;
    reason: string | null;
  },
): Promise<'created' | 'updated' | 'unchanged'> => {
  const { branchAnalyteId, monthDate, level, limit, policyId, userId, reason } = params;
  const { rows: existing } = await client.query<{ id: number } & Record<(typeof INPUT_KEYS)[number], unknown>>(
    `SELECT id::int AS id, cv::float8 AS cv, mean_value::float8 AS mean, group_mean::float8 AS group_mean,
            mean_source, group_n, lot, notes
       FROM analytical.level_results
      WHERE branch_analyte_id = $1 AND period_month = $2::date AND level = $3
      FOR UPDATE`,
    [branchAnalyteId, monthDate, level.level],
  );
  const next = levelValues(level);
  // El origen «no registrado» solo existe en el historico importado: se conserva, no se asigna.
  if (next.mean_source === 'PEER_UNRECORDED' && existing[0]?.mean_source !== 'PEER_UNRECORDED') {
    invalid(`Nivel ${level.level}: elija de donde salio la media del grupo.`);
  }
  const snapshot = [limit.limit_id, limit.source_name, limit.allowable_cv, limit.allowable_bias, limit.allowable_te, policyId];

  if (!existing.length) {
    await client.query(
      `INSERT INTO analytical.level_results
         (branch_analyte_id, period_month, level, cv, mean_value, group_mean, mean_source, group_n, lot, notes,
          limit_id, source_name, allowable_cv, allowable_bias, allowable_te, westgard_policy_id, captured_by_user_id)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [branchAnalyteId, monthDate, level.level, next.cv, next.mean, next.group_mean, next.mean_source, next.group_n,
        next.lot, next.notes, ...snapshot, userId],
    );
    return 'created';
  }

  const current = existing[0]!;
  const previous = Object.fromEntries(INPUT_KEYS.map((key) => [key, current[key] ?? null]));
  const changed = INPUT_KEYS.some((key) => previous[key] !== next[key]);
  if (!changed) return 'unchanged';
  // Una correccion sin motivo dejaria el historial sin el porque (trazabilidad ISO 15189 8.4).
  if (!reason?.trim()) invalid(`Nivel ${level.level}: indique el motivo de la corrección.`);
  await client.query(
    `INSERT INTO analytical.level_result_changes (level_result_id, previous_values, new_values, reason, changed_by_user_id)
     VALUES ($1, $2::jsonb, $3::jsonb, $4, $5)`,
    [current.id, JSON.stringify(previous), JSON.stringify(next), reason, userId],
  );
  await client.query(
    `UPDATE analytical.level_results
        SET cv = $2, mean_value = $3, group_mean = $4, mean_source = $5, group_n = $6, lot = $7, notes = $8,
            limit_id = $9, source_name = $10, allowable_cv = $11, allowable_bias = $12, allowable_te = $13,
            westgard_policy_id = $14, updated_by_user_id = $15, updated_at = NOW()
      WHERE id = $1`,
    [current.id, next.cv, next.mean, next.group_mean, next.mean_source, next.group_n, next.lot, next.notes, ...snapshot, userId],
  );
  return 'updated';
};

/**
 * Guarda los niveles de un analito en un mes. Todos los niveles del mes quedan
 * evaluados con el limite vigente al guardar; cada correccion queda en historial.
 */
export const saveCapture = async (
  userId: string,
  branchAnalyteId: number,
  month: string,
  input: SaveCaptureInput,
): Promise<SheetItem> => {
  assertMonthNotFuture(month);
  const monthDate = monthToDate(month);
  const { rows: ba } = await pool.query<{ branch_id: number; is_active: boolean }>(
    'SELECT branch_id::int AS branch_id, is_active FROM analytical.branch_analytes WHERE id = $1',
    [branchAnalyteId],
  );
  if (!ba.length) notFound('El analito no esta asignado a la sucursal.');
  if (!ba[0]!.is_active) invalid('El analito esta dado de baja en esta sucursal.');

  const all = await canManageAll(userId);
  const [base] = await loadBaseRows(ba[0]!.branch_id, monthDate, {
    branchAnalyteId,
    ...(all ? {} : { onlyUserId: userId }),
  });
  if (!base) invalid('No tiene asignado este analito para captura.');
  const limit = base!.current_limit;
  if (!limit) invalid('El analito no tiene limite vigente para ese mes; registrelo antes de capturar.');
  const outOfRange = input.levels.find((level) => level.level > base!.level_count);
  if (outOfRange) invalid(`El analito tiene ${base!.level_count} niveles; no existe el nivel ${outOfRange.level}.`);
  if ((await loadLockedIds([branchAnalyteId], monthDate)).size) {
    conflict('El registro de este mes y área está en firma o cerrado; pida a quien autoriza que lo reabra.');
  }
  const extensionIds = await assertCaptureOpen([branchAnalyteId], month);
  if ((await loadNoDataMonths([branchAnalyteId], [monthDate])).length) {
    conflict('Este mes está registrado sin datos; anule la justificación para capturar.');
  }
  const policy = await findPolicyForMonth(monthDate);
  if (!policy) invalid('No hay version de reglas de control vigente para ese mes; registrela antes de capturar.');

  const client = await pool.connect();
  const outcome: Record<string, number> = { created: 0, updated: 0, unchanged: 0 };
  try {
    await client.query('BEGIN');
    for (const level of input.levels) {
      const result = await upsertLevel(client, {
        branchAnalyteId,
        monthDate,
        level,
        limit: limit!,
        policyId: policy!.id,
        userId,
        reason: input.reason,
      });
      outcome[result]! += 1;
    }
    // Todos los niveles del mes quedan con el mismo limite y la misma version de reglas.
    await client.query(
      `UPDATE analytical.level_results
          SET limit_id = $3, source_name = $4, allowable_cv = $5, allowable_bias = $6, allowable_te = $7,
              westgard_policy_id = $8
        WHERE branch_analyte_id = $1 AND period_month = $2::date
          AND (limit_id <> $3 OR westgard_policy_id <> $8)`,
      [branchAnalyteId, monthDate, limit!.limit_id, limit!.source_name, limit!.allowable_cv, limit!.allowable_bias,
        limit!.allowable_te, policy!.id],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  if (outcome.created || outcome.updated) {
    await auditAnalytical(userId, 'analytical_results_captured', 'analytical_branch_analyte', branchAnalyteId, {
      month,
      ...outcome,
      reason: input.reason,
      ...(extensionIds.length ? { extension_id: extensionIds[0] } : {}),
    });
  }
  const [item] = await buildSheet([base!], month);
  return item!;
};
