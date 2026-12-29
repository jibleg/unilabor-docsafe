import pool from '../../config/db';
import type { OpenUnlockInput, SaveResultInput } from '../../schemas/quality-indicators.schema';
import { withTransaction } from '../../utils/transaction';
import { conflict, forbidden, invalid, isUniqueViolation, notFound } from '../analytical/analytical-errors';
import { monthToDate } from '../analytical/analytical-shared';
import { localToInstant } from '../analytical/capture-window.rules';
import { loadResponsibles, type Person } from './branch-settings.service';
import { loadTargets, type Indicator } from './catalog.service';
import {
  amountsError,
  computeValue,
  evaluate,
  isPeriodStart,
  nextPeriod,
  periodName,
  periodsOfYear,
  periodStatus,
  reconcileQuarter,
  targetFor,
  type Evaluation,
  type PeriodStatus,
} from './rules';
import { auditIndicators, INDICATOR_COLUMNS, loadAccess } from './shared';

/** Captura de numerador y denominador por periodo, con historial y autorizaciones fuera de plazo. */

/** Una autorización fuera de plazo no puede durar más que esto. */
const MAX_UNLOCK_DAYS = 31;

export interface BaseRow extends Indicator {
  branch_indicator_id: number;
  branch_id: number;
  due_days: number | null;
  start_month: string;
}
interface StoredResult {
  numerator: number;
  denominator: number | null;
  notes: string | null;
  version: number;
  updated_at: Date;
  updated_by_name: string | null;
}
interface UnlockInfo {
  id: number;
  closes_at: Date;
  reason: string;
  opened_by_name: string | null;
}

export interface PeriodItem extends PeriodStatus, Evaluation {
  /** AAAA-MM del primer mes. */
  period: string;
  target: number | null;
  result: (StoredResult & { value: number | null }) | null;
  unlock: UnlockInfo | null;
}

export interface CaptureItem extends BaseRow {
  responsibles: Person[];
  /** Quien consulta puede capturarlo (responsable o administrador de indicadores). */
  can_capture: boolean;
  periods: PeriodItem[];
  /** Periodos que no cuadran con otro indicador. */
  warnings: string[];
}

export const loadBase = async (filter: { branchId?: number; id?: number; onlyUserId?: string | null }): Promise<BaseRow[]> => {
  const { rows } = await pool.query<BaseRow>(
    `SELECT ${INDICATOR_COLUMNS}, bi.id::int AS branch_indicator_id, bi.branch_id::int AS branch_id,
            bi.due_days::int AS due_days, to_char(bi.start_month, 'YYYY-MM') AS start_month
       FROM quality_indicators.branch_indicators bi
       JOIN quality_indicators.indicators i ON i.id = bi.indicator_id
      WHERE bi.is_active AND i.is_active
        AND ($1::bigint IS NULL OR bi.branch_id = $1) AND ($2::bigint IS NULL OR bi.id = $2)
        AND ($3::uuid IS NULL OR EXISTS (
              SELECT 1 FROM quality_indicators.responsibles rs
               WHERE rs.branch_indicator_id = bi.id AND rs.user_id = $3 AND rs.revoked_at IS NULL))
      ORDER BY i.number`,
    [filter.branchId ?? null, filter.id ?? null, filter.onlyUserId ?? null],
  );
  return rows;
};

const byPeriod = <T extends { branch_indicator_id: number; period: string }>(rows: T[]) =>
  new Map(rows.map((row) => [`${row.branch_indicator_id}|${row.period}`, row]));

export const loadResults = async (ids: number[], from: string, to: string) => {
  const { rows } = await pool.query<StoredResult & { branch_indicator_id: number; period: string }>(
    `SELECT r.branch_indicator_id::int AS branch_indicator_id, to_char(r.period_start, 'YYYY-MM') AS period,
            r.numerator::float8 AS numerator, r.denominator::float8 AS denominator, r.notes, r.version,
            r.updated_at, u.full_name AS updated_by_name
       FROM quality_indicators.results r LEFT JOIN public.users u ON u.id = r.updated_by_user_id
      WHERE r.branch_indicator_id = ANY($1::bigint[]) AND r.period_start >= $2::date AND r.period_start < $3::date`,
    [ids, monthToDate(from), monthToDate(to)],
  );
  return byPeriod(rows);
};

const loadUnlocks = async (ids: number[], from: string, to: string) => {
  const { rows } = await pool.query<UnlockInfo & { branch_indicator_id: number; period: string }>(
    `SELECT DISTINCT ON (c.branch_indicator_id, c.period_start) c.branch_indicator_id::int AS branch_indicator_id,
            to_char(c.period_start, 'YYYY-MM') AS period, c.id::int AS id, c.closes_at, c.reason, u.full_name AS opened_by_name
       FROM quality_indicators.capture_unlocks c LEFT JOIN public.users u ON u.id = c.opened_by_user_id
      WHERE c.branch_indicator_id = ANY($1::bigint[]) AND c.period_start >= $2::date AND c.period_start < $3::date
        AND c.ended_at IS NULL AND c.closes_at > NOW()
      ORDER BY c.branch_indicator_id, c.period_start, c.closes_at DESC`,
    [ids, monthToDate(from), monthToDate(to)],
  );
  return byPeriod(rows);
};

/** Avisos de la unidad en el año, por indicador: cada par que no cuadra avisa en los dos. */
const loadReconciliations = async (branchId: number, year: number): Promise<Map<number, string[]>> => {
  const { rows } = await pool.query<{
    quarterly_id: number; monthly_id: number; quarterly: string; monthly: string; subject: string;
    quarters: Record<string, number> | null; months: Record<string, number> | null;
  }>(
    `SELECT rc.quarterly_indicator_id::int AS quarterly_id, rc.monthly_indicator_id::int AS monthly_id,
            q.name AS quarterly, m.name AS monthly, rc.subject,
            (SELECT json_object_agg(to_char(r.period_start, 'YYYY-MM'), r.numerator) FROM quality_indicators.results r
              WHERE r.branch_indicator_id = bq.id AND r.period_start >= $2::date AND r.period_start < $3::date) AS quarters,
            (SELECT json_object_agg(to_char(r.period_start, 'YYYY-MM'), r.denominator) FROM quality_indicators.results r
              WHERE r.branch_indicator_id = bm.id AND r.period_start >= $2::date AND r.period_start < $3::date) AS months
       FROM quality_indicators.reconciliations rc
       JOIN quality_indicators.indicators q ON q.id = rc.quarterly_indicator_id AND q.is_active
       JOIN quality_indicators.indicators m ON m.id = rc.monthly_indicator_id AND m.is_active
       JOIN quality_indicators.branch_indicators bq ON bq.indicator_id = q.id AND bq.branch_id = $1 AND bq.is_active
       JOIN quality_indicators.branch_indicators bm ON bm.indicator_id = m.id AND bm.branch_id = $1 AND bm.is_active`,
    [branchId, `${year}-01-01`, `${year + 1}-01-01`],
  );
  const out = new Map<number, string[]>();
  for (const row of rows) {
    const months = new Map(Object.entries(row.months ?? {}).map(([key, value]) => [key, Number(value)]));
    const messages = periodsOfYear('QUARTERLY', year).flatMap(
      (quarter) => reconcileQuarter(quarter, row.quarters?.[quarter] ?? null, months, row) ?? [],
    );
    for (const id of [row.quarterly_id, row.monthly_id]) out.set(id, [...(out.get(id) ?? []), ...messages]);
  }
  return out;
};

const buildItems = async (bases: BaseRow[], year: number, canCapture: (base: BaseRow, people: Person[]) => boolean): Promise<CaptureItem[]> => {
  if (!bases.length) return [];
  const ids = bases.map((base) => base.branch_indicator_id);
  const [results, unlocks, targets, people, warnings] = await Promise.all([
    loadResults(ids, `${year}-01`, `${year + 1}-01`),
    loadUnlocks(ids, `${year}-01`, `${year + 1}-01`),
    loadTargets(bases.map((base) => base.id)),
    loadResponsibles(ids),
    // Los avisos son de una unidad; al comparar varias no se usan.
    bases.every((base) => base.branch_id === bases[0]!.branch_id) ? loadReconciliations(bases[0]!.branch_id, year) : new Map<number, string[]>(),
  ]);
  const now = new Date();
  return bases.map((base) => {
    const responsibles = people.get(base.branch_indicator_id) ?? [];
    return {
      ...base,
      responsibles,
      can_capture: canCapture(base, responsibles),
      warnings: warnings.get(base.id) ?? [],
      periods: periodsOfYear(base.frequency, year).map((period) => {
        const key = `${base.branch_indicator_id}|${period}`;
        const stored = results.get(key);
        const unlock = unlocks.get(key) ?? null;
        const target = targetFor(targets.get(base.id) ?? [], base.frequency, period);
        const value = stored ? computeValue(base.kind, base.direction, stored.numerator, stored.denominator) : null;
        return {
          period,
          target,
          ...periodStatus(base, period, unlock !== null, now),
          ...evaluate(base.direction, value, target, base.yellow_from),
          result: stored ? { ...stored, value } : null,
          unlock,
        };
      }),
    };
  });
};

const isResponsible = (userId: string, people: Person[]) => people.some((person) => person.user_id === userId);

/** Indicadores de la unidad en el año: todos para quien administra o autoriza; los propios para el responsable. */
export const getCaptureSheet = async (userId: string, branchId: number, year: number): Promise<CaptureItem[]> => {
  const access = await loadAccess(userId);
  const all = access.canManage || access.canUnlock;
  const bases = await loadBase({ branchId, onlyUserId: all ? null : userId });
  return buildItems(bases, year, (_base, people) => access.canManage || (access.canCapture && isResponsible(userId, people)));
};

/** Indicadores activos de la unidad en el año, solo para consulta; `id` limita a uno. */
export const loadUnitItems = async (branchId: number, year: number, id?: number): Promise<CaptureItem[]> =>
  buildItems(await loadBase(id === undefined ? { branchId } : { branchId, id }), year, () => false);

/** Los de todas las unidades activas, para compararlas. */
export const loadAllItems = async (year: number): Promise<CaptureItem[]> => buildItems(await loadBase({}), year, () => false);

/** Unidades que miden indicadores; con `userId`, solo donde es responsable de alguno. */
export const listMeasuredBranches = async (userId: string | null = null) => {
  const { rows } = await pool.query<{ id: number; name: string }>(
    `SELECT u.id::int AS id, u.name FROM public.helpdesk_asset_units u
      WHERE u.is_active AND EXISTS (
        SELECT 1 FROM quality_indicators.branch_indicators bi
          JOIN quality_indicators.indicators i ON i.id = bi.indicator_id AND i.is_active
         WHERE bi.branch_id = u.id AND bi.is_active
           AND ($1::uuid IS NULL OR EXISTS (SELECT 1 FROM quality_indicators.responsibles rs
                 WHERE rs.branch_indicator_id = bi.id AND rs.user_id = $1 AND rs.revoked_at IS NULL)))
      ORDER BY u.sort_order, u.name`,
    [userId],
  );
  return rows;
};

/** Unidades donde el usuario tiene algo que ver en Captura. */
export const listCaptureBranches = async (userId: string) => {
  const access = await loadAccess(userId);
  return listMeasuredBranches(access.canManage || access.canUnlock ? null : userId);
};

const loadOne = async (id: number, period: string): Promise<BaseRow> => {
  const [base] = await loadBase({ id });
  if (!base) return notFound('Ese indicador no está activo en la unidad.');
  if (!isPeriodStart(base.frequency, period)) invalid('El periodo no corresponde a la periodicidad del indicador.');
  return base;
};

const liveUnlock = async (base: BaseRow, period: string) =>
  [...(await loadUnlocks([base.branch_indicator_id], period, nextPeriod(base.frequency, period))).values()][0] ?? null;

export const saveResult = async (userId: string, input: SaveResultInput): Promise<CaptureItem> => {
  const [access, base] = await Promise.all([loadAccess(userId), loadOne(input.branch_indicator_id, input.period)]);
  const [people, unlock] = await Promise.all([loadResponsibles([base.branch_indicator_id]), liveUnlock(base, input.period)]);
  if (!access.canManage && !isResponsible(userId, people.get(base.branch_indicator_id) ?? [])) {
    forbidden('Solo captura quien es responsable del indicador en esta unidad.');
  }
  const name = periodName(base.frequency, input.period);
  const now = new Date();
  const status = periodStatus(base, input.period, unlock !== null, now);
  if (status.state === 'BEFORE_START') conflict(`El indicador todavía no se medía en ${name}.`);
  if (status.state === 'FUTURE') conflict(`${name[0]!.toUpperCase()}${name.slice(1)} aún no termina; se captura al cerrar el periodo.`);
  if (status.state === 'CLOSED') conflict(`Venció el plazo para capturar ${name}. El administrador del sistema puede autorizarlo.`);
  const problem = amountsError(base.kind, input.numerator, input.denominator);
  if (problem) invalid(problem);
  const usedUnlock = unlock && periodStatus(base, input.period, false, now).state === 'CLOSED' ? unlock.id : null;
  const notes = input.notes || null;
  const reason = input.reason || null;

  const saved = await withTransaction(async (client) => {
    const { rows } = await client.query<StoredResult & { id: number }>(
      `SELECT id::int AS id, numerator::float8 AS numerator, denominator::float8 AS denominator, notes, version
         FROM quality_indicators.results WHERE branch_indicator_id = $1 AND period_start = $2::date FOR UPDATE`,
      [base.branch_indicator_id, monthToDate(input.period)],
    );
    const before = rows[0] ?? null;
    if ((before?.version ?? null) !== input.version) conflict('Otra persona cambió esta captura. Vuelva a cargar la página y revise el valor actual.');
    if (before && before.numerator === input.numerator && before.denominator === input.denominator && before.notes === notes) {
      invalid('No hay cambios por guardar.');
    }
    // Actualizar el avance de un periodo abierto no es corregir.
    if (before && !status.in_progress && !reason) invalid('Indique el motivo de la corrección; queda en el historial.');
    const values = [input.numerator, input.denominator, notes, userId];
    const { rows: stored } = before
      ? await client.query<{ id: number; version: number }>(
          `UPDATE quality_indicators.results
              SET numerator = $1, denominator = $2, notes = $3, updated_by_user_id = $4, updated_at = NOW(), version = version + 1
            WHERE id = $5 RETURNING id::int AS id, version`,
          [...values, before.id],
        )
      : await client.query<{ id: number; version: number }>(
          `INSERT INTO quality_indicators.results
                  (numerator, denominator, notes, captured_by_user_id, updated_by_user_id, branch_indicator_id, period_start)
           VALUES ($1, $2, $3, $4, $4, $5, $6::date) RETURNING id::int AS id, version`,
          [...values, base.branch_indicator_id, monthToDate(input.period)],
        );
    const row = stored[0]!;
    await client.query(
      `INSERT INTO quality_indicators.result_changes (numerator, denominator, notes, changed_by_user_id, result_id, version, reason, unlock_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [...values, row.id, row.version, reason, usedUnlock],
    );
    return { id: row.id, before };
  }).catch((error: unknown) => {
    if (isUniqueViolation(error)) return conflict('Otra persona acaba de capturar este periodo. Vuelva a cargar la página.');
    throw error;
  });

  await auditIndicators(userId, saved.before ? 'QUALITY_INDICATOR_RESULT_CORRECTED' : 'QUALITY_INDICATOR_RESULT_CAPTURED', 'quality_indicator_result', saved.id, {
    indicator: base.name,
    branch_id: base.branch_id,
    period: input.period,
    before: saved.before && { numerator: saved.before.numerator, denominator: saved.before.denominator },
    after: { numerator: input.numerator, denominator: input.denominator },
    reason,
    unlock_id: usedUnlock,
  });
  const [item] = await buildItems([base], Number(input.period.slice(0, 4)), () => true);
  return item!;
};

export interface ChangeRow {
  version: number;
  numerator: number;
  denominator: number | null;
  value: number | null;
  notes: string | null;
  reason: string | null;
  changed_at: Date;
  changed_by_name: string | null;
  /** Motivo de la autorización, si se capturó fuera de plazo. */
  unlock_reason: string | null;
}

/** Captura original y cada cambio, del más reciente al más antiguo. */
export const getResultHistory = async (userId: string, branchIndicatorId: number, period: string): Promise<ChangeRow[]> => {
  const [access, base, people] = await Promise.all([loadAccess(userId), loadOne(branchIndicatorId, period), loadResponsibles([branchIndicatorId])]);
  if (!access.canManage && !access.canUnlock && !isResponsible(userId, people.get(branchIndicatorId) ?? [])) {
    forbidden('Solo lo consulta quien es responsable del indicador en esta unidad.');
  }
  const { rows } = await pool.query<Omit<ChangeRow, 'value'>>(
    `SELECT h.version, h.numerator::float8 AS numerator, h.denominator::float8 AS denominator, h.notes, h.reason,
            h.changed_at, u.full_name AS changed_by_name, c.reason AS unlock_reason
       FROM quality_indicators.result_changes h
       JOIN quality_indicators.results r ON r.id = h.result_id
       LEFT JOIN public.users u ON u.id = h.changed_by_user_id
       LEFT JOIN quality_indicators.capture_unlocks c ON c.id = h.unlock_id
      WHERE r.branch_indicator_id = $1 AND r.period_start = $2::date ORDER BY h.version DESC`,
    [branchIndicatorId, monthToDate(period)],
  );
  return rows.map((row) => ({ ...row, value: computeValue(base.kind, base.direction, row.numerator, row.denominator) }));
};

/** Autoriza capturar un periodo vencido hasta el final del día elegido. */
export const openUnlock = async (userId: string, input: OpenUnlockInput): Promise<{ id: number }> => {
  const base = await loadOne(input.branch_indicator_id, input.period);
  const closesAt = localToInstant(input.close_date, '23:59');
  if (closesAt.getTime() <= Date.now()) invalid('La fecha límite no puede ser anterior a hoy.');
  if (closesAt.getTime() > Date.now() + MAX_UNLOCK_DAYS * 86_400_000) invalid(`La autorización puede durar hasta ${MAX_UNLOCK_DAYS} días.`);
  const unlock = await liveUnlock(base, input.period);
  if (periodStatus(base, input.period, unlock !== null, new Date()).state !== 'CLOSED') conflict('Ese periodo no está vencido; no necesita autorización.');
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO quality_indicators.capture_unlocks (branch_indicator_id, period_start, reason, opened_by_user_id, closes_at)
     VALUES ($1, $2::date, $3, $4, $5) RETURNING id::int AS id`,
    [base.branch_indicator_id, monthToDate(input.period), input.reason, userId, closesAt],
  );
  await auditIndicators(userId, 'QUALITY_INDICATOR_UNLOCK_OPENED', 'quality_branch_indicator', base.branch_indicator_id, {
    ...input,
    indicator: base.name,
    unlock_id: rows[0]!.id,
  });
  return rows[0]!;
};

export const endUnlock = async (userId: string, id: number): Promise<{ ended: true }> => {
  const { rows } = await pool.query<{ branch_indicator_id: number; period: string }>(
    `UPDATE quality_indicators.capture_unlocks SET ended_at = NOW(), ended_by_user_id = $2
      WHERE id = $1 AND ended_at IS NULL AND closes_at > NOW()
      RETURNING branch_indicator_id::int AS branch_indicator_id, to_char(period_start, 'YYYY-MM') AS period`,
    [id, userId],
  );
  const ended = rows[0] ?? conflict('Esa autorización ya no está vigente.');
  await auditIndicators(userId, 'QUALITY_INDICATOR_UNLOCK_ENDED', 'quality_branch_indicator', ended.branch_indicator_id, { unlock_id: id, period: ended.period });
  return { ended: true };
};
