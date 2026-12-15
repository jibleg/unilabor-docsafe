import pool from '../../config/db';
import type { CreateIndicatorInput, Direction, Frequency, IndicatorKind, SetTargetInput, UpdateIndicatorInput } from '../../schemas/quality-indicators.schema';
import { withTransaction } from '../../utils/transaction';
import { conflict, invalid, isUniqueViolation, notFound } from '../analytical/analytical-errors';
import { buildUpdateSet, monthToDate } from '../analytical/analytical-shared';
import { auditIndicators, INDICATOR_COLUMNS } from './shared';

export interface Indicator {
  id: number;
  number: number;
  name: string;
  process: string;
  objective: string;
  formula: string;
  direction: Direction;
  frequency: Frequency;
  kind: IndicatorKind;
  unit: string;
  responsible_label: string;
  data_source: string;
  capture_notes: string;
  numerator_label: string;
  denominator_label: string | null;
  default_denominator: number | null;
  yellow_from: number;
  allow_progress: boolean;
  is_active: boolean;
}

export interface TargetRow {
  target: number;
  /** AAAA-MM */
  valid_from: string;
  updated_at: Date;
  updated_by_name: string | null;
}

export interface CatalogIndicator extends Indicator {
  /** De la más reciente a la más antigua. */
  targets: TargetRow[];
  /** Con resultados ya no se cambian la periodicidad ni el tipo. */
  has_results: boolean;
}

export const loadTargets = async (indicatorIds?: number[]): Promise<Map<number, TargetRow[]>> => {
  const { rows } = await pool.query<TargetRow & { indicator_id: number }>(
    `SELECT t.indicator_id::int AS indicator_id, t.target::float8 AS target, to_char(t.valid_from, 'YYYY-MM') AS valid_from,
            t.updated_at, u.full_name AS updated_by_name
       FROM quality_indicators.targets t LEFT JOIN public.users u ON u.id = t.updated_by_user_id
      WHERE $1::bigint[] IS NULL OR t.indicator_id = ANY($1::bigint[])
      ORDER BY t.valid_from DESC`,
    [indicatorIds ?? null],
  );
  const out = new Map<number, TargetRow[]>();
  for (const { indicator_id, ...row } of rows) out.set(indicator_id, [...(out.get(indicator_id) ?? []), row]);
  return out;
};

export const listCatalog = async (): Promise<CatalogIndicator[]> => {
  const [{ rows }, targets] = await Promise.all([
    pool.query<Indicator & { has_results: boolean }>(
      `SELECT ${INDICATOR_COLUMNS},
              EXISTS (SELECT 1 FROM quality_indicators.results r
                        JOIN quality_indicators.branch_indicators bi ON bi.id = r.branch_indicator_id
                       WHERE bi.indicator_id = i.id) AS has_results
         FROM quality_indicators.indicators i ORDER BY i.number`,
    ),
    loadTargets(),
  ]);
  return rows.map((row) => ({ ...row, targets: targets.get(row.id) ?? [] }));
};

const duplicated = (error: unknown): never => {
  if (isUniqueViolation(error)) conflict('Ya existe un indicador con ese número o ese nombre.');
  throw error;
};

const assertTarget = (kind: IndicatorKind, target: number) => {
  if (kind === 'PERCENT' && target > 100) invalid('Una meta en porcentaje no puede ser mayor que 100.');
};

export const createIndicator = async (userId: string, input: CreateIndicatorInput): Promise<{ id: number }> => {
  const { target, valid_from, ...fields } = input;
  assertTarget(fields.kind, target);
  const { sets, values } = buildUpdateSet({ ...fields, updated_by_user_id: userId });
  const id = await withTransaction(async (client) => {
    const columns = sets.map((set) => set.split(' = ')[0]).join(', ');
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO quality_indicators.indicators (${columns}) VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id::int AS id`,
      values,
    );
    await client.query(
      'INSERT INTO quality_indicators.targets (indicator_id, target, valid_from, updated_by_user_id) VALUES ($1, $2, $3::date, $4)',
      [rows[0]!.id, target, monthToDate(valid_from), userId],
    );
    return rows[0]!.id;
  }).catch(duplicated);
  await auditIndicators(userId, 'QUALITY_INDICATOR_CREATE', 'quality_indicator', id, { name: input.name, target, valid_from });
  return { id };
};

export const updateIndicator = async (userId: string, id: number, input: UpdateIndicatorInput): Promise<{ updated: true }> => {
  const changes = await withTransaction(async (client) => {
    const { rows } = await client.query<Indicator>(
      `SELECT ${INDICATOR_COLUMNS} FROM quality_indicators.indicators i WHERE i.id = $1 FOR UPDATE`,
      [id],
    );
    const before = rows[0] ?? notFound('El indicador no existe.');
    const changed = (Object.keys(input) as Array<keyof UpdateIndicatorInput>).filter((key) => input[key] !== before[key]);
    if (!changed.length) return null;
    // Reinterpretarían lo ya capturado (un mes no puede volverse trimestre ni un porcentaje, conteo).
    if (changed.includes('frequency') || changed.includes('kind') || changed.includes('direction')) {
      const { rowCount } = await client.query(
        `SELECT 1 FROM quality_indicators.results r JOIN quality_indicators.branch_indicators bi ON bi.id = r.branch_indicator_id
          WHERE bi.indicator_id = $1 LIMIT 1`,
        [id],
      );
      if (rowCount) conflict('El indicador ya tiene resultados: no se pueden cambiar la periodicidad, el tipo ni el sentido. Cree otro indicador.');
    }
    const { sets, values } = buildUpdateSet(Object.fromEntries(changed.map((key) => [key, input[key]])));
    await client.query(
      `UPDATE quality_indicators.indicators SET ${sets.join(', ')}, updated_at = NOW(), updated_by_user_id = $${values.length + 1} WHERE id = $${values.length + 2}`,
      [...values, userId, id],
    );
    return Object.fromEntries(changed.map((key) => [key, { before: before[key], after: input[key] }]));
  }).catch(duplicated);
  if (changes) await auditIndicators(userId, 'QUALITY_INDICATOR_UPDATE', 'quality_indicator', id, { changes });
  return { updated: true };
};

/** Meta desde un mes. Una vigencia nueva no toca los periodos anteriores; repetir el mes la corrige. */
export const setTarget = async (userId: string, id: number, input: SetTargetInput): Promise<{ updated: true }> => {
  const [{ rows }, targets] = await Promise.all([
    pool.query<{ kind: IndicatorKind }>('SELECT kind FROM quality_indicators.indicators WHERE id = $1', [id]),
    loadTargets([id]),
  ]);
  const { kind } = rows[0] ?? notFound('El indicador no existe.');
  assertTarget(kind, input.target);
  const previous = targets.get(id)?.find((row) => row.valid_from === input.valid_from)?.target ?? null;
  await pool.query(
    `INSERT INTO quality_indicators.targets (indicator_id, target, valid_from, updated_by_user_id) VALUES ($1, $2, $3::date, $4)
     ON CONFLICT (indicator_id, valid_from)
     DO UPDATE SET target = EXCLUDED.target, updated_at = NOW(), updated_by_user_id = EXCLUDED.updated_by_user_id`,
    [id, input.target, monthToDate(input.valid_from), userId],
  );
  await auditIndicators(userId, 'QUALITY_INDICATOR_TARGET_SET', 'quality_indicator', id, { ...input, previous });
  return { updated: true };
};
