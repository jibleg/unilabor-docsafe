import type { PoolClient } from 'pg';
import pool from '../../config/db';
import type { CreateWestgardPolicyInput, UpdateWestgardPolicyInput } from '../../schemas/analytical/westgard.schema';
import { conflict, invalid, isUniqueViolation, notFound } from './analytical-errors';
import { auditAnalytical, buildUpdateSet, monthToDate } from './analytical-shared';
import type { WestgardTier } from './performance-calc';

/**
 * Versiones de la tabla sigma -> reglas de control del ANA-PRC-003. La version
 * de un mes es la de mayor `valid_from` que no lo rebase; cada resultado guarda
 * la que uso. Las reglas de una version no se editan: un cambio es version nueva.
 */

export interface WestgardPolicy {
  id: number;
  document_code: string;
  document_version: string;
  /** AAAA-MM */
  valid_from: string;
  notes: string | null;
  created_by_name: string | null;
  created_at: string;
  /** Meses-analito evaluados con esta version. */
  usage_count: number;
  tiers: Array<WestgardTier & { level_count: 2 | 3 }>;
}

/** Etiqueta corta para mostrar junto a la regla. */
export const policyLabel = (policy: Pick<WestgardPolicy, 'document_code' | 'document_version'>) =>
  `${policy.document_code} · ${policy.document_version}`;

const POLICY_SELECT = `
  SELECT p.id::int AS id, p.document_code, p.document_version, to_char(p.valid_from, 'YYYY-MM') AS valid_from,
         p.notes, us.full_name AS created_by_name, p.created_at,
         (SELECT COUNT(DISTINCT (r.branch_analyte_id, r.period_month))::int
            FROM analytical.level_results r WHERE r.westgard_policy_id = p.id) AS usage_count,
         COALESCE((SELECT json_agg(json_build_object('level_count', t.level_count, 'min_sigma', t.min_sigma::float8,
                                                     'rules', t.rules, 'n', t.n, 'r', t.r)
                                   ORDER BY t.level_count, t.min_sigma DESC NULLS LAST)
                     FROM analytical.westgard_policy_rules t WHERE t.policy_id = p.id), '[]') AS tiers
    FROM analytical.westgard_policies p
    LEFT JOIN public.users us ON us.id = p.created_by_user_id`;

export const listWestgardPolicies = async (): Promise<WestgardPolicy[]> =>
  (await pool.query<WestgardPolicy>(`${POLICY_SELECT} ORDER BY p.valid_from DESC`)).rows;

const getPolicy = async (id: number): Promise<WestgardPolicy> => {
  const { rows } = await pool.query<WestgardPolicy>(`${POLICY_SELECT} WHERE p.id = $1`, [id]);
  if (!rows.length) notFound('La version de reglas no existe.');
  return rows[0]!;
};

/** Versiones por id (las que guardaron los resultados). */
export const loadPoliciesById = async (ids: number[]): Promise<Map<number, WestgardPolicy>> => {
  if (!ids.length) return new Map();
  const { rows } = await pool.query<WestgardPolicy>(`${POLICY_SELECT} WHERE p.id = ANY($1::bigint[])`, [ids]);
  return new Map(rows.map((row) => [row.id, row]));
};

/** Version vigente en un mes ('AAAA-MM-01'). */
export const findPolicyForMonth = async (monthDate: string, client?: PoolClient): Promise<WestgardPolicy | null> => {
  const { rows } = await (client ?? pool).query<WestgardPolicy>(
    `${POLICY_SELECT} WHERE p.valid_from <= $1::date ORDER BY p.valid_from DESC LIMIT 1`,
    [monthDate],
  );
  return rows[0] ?? null;
};

/** Renglones de la version para un numero de niveles. */
export const tiersFor = (policy: WestgardPolicy, levelCount: number): WestgardTier[] =>
  policy.tiers
    .filter((tier) => tier.level_count === (levelCount >= 3 ? 3 : 2))
    .map(({ min_sigma, rules, n, r }) => ({ min_sigma, rules, n, r }));

export const createWestgardPolicy = async (input: CreateWestgardPolicyInput, userId: string): Promise<WestgardPolicy> => {
  const client = await pool.connect();
  let id = 0;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO analytical.westgard_policies (document_code, document_version, valid_from, notes, created_by_user_id)
       VALUES ($1, $2, $3::date, $4, $5) RETURNING id::int AS id`,
      [input.document_code, input.document_version, monthToDate(input.valid_from), input.notes ?? null, userId],
    );
    id = rows[0]!.id;
    for (const tier of input.tiers) {
      await client.query(
        `INSERT INTO analytical.westgard_policy_rules (policy_id, level_count, min_sigma, rules, n, r)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, tier.level_count, tier.min_sigma, tier.rules, tier.n, tier.r],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    if (isUniqueViolation(error)) conflict('Ya existe una version de reglas vigente desde ese mes.');
    throw error;
  } finally {
    client.release();
  }
  await auditAnalytical(userId, 'analytical_westgard_policy_created', 'analytical_westgard_policy', id, {
    document_code: input.document_code,
    document_version: input.document_version,
    valid_from: input.valid_from,
  });
  return getPolicy(id);
};

/** Solo datos del documento; las reglas no cambian. */
export const updateWestgardPolicy = async (
  id: number,
  input: UpdateWestgardPolicyInput,
  userId: string,
): Promise<WestgardPolicy> => {
  const before = await getPolicy(id);
  const { sets, values } = buildUpdateSet(input, 2);
  if (!sets.length) invalid('No hay cambios que guardar.');
  await pool.query(
    `UPDATE analytical.westgard_policies SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1`,
    [id, ...values],
  );
  await auditAnalytical(userId, 'analytical_westgard_policy_updated', 'analytical_westgard_policy', id, {
    before: { document_code: before.document_code, document_version: before.document_version, notes: before.notes },
    changes: input,
  });
  return getPolicy(id);
};
