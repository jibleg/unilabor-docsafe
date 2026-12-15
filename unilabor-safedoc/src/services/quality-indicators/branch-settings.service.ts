import type { PoolClient } from 'pg';
import pool from '../../config/db';
import type { SetBranchIndicatorsInput } from '../../schemas/quality-indicators.schema';
import { withTransaction } from '../../utils/transaction';
import { invalid, notFound } from '../analytical/analytical-errors';
import { monthToDate } from '../analytical/analytical-shared';
import { auditIndicators, CAPTURE_PERMISSION } from './shared';

/** Qué indicadores mide cada unidad, con su plazo, su inicio y sus responsables. */

export interface Person {
  user_id: string;
  full_name: string;
}
export interface Candidate extends Person {
  email: string;
}
export interface BranchSetting {
  indicator_id: number;
  /** null = la unidad no lo mide todavía. */
  branch_indicator_id: number | null;
  is_active: boolean;
  due_days: number | null;
  /** AAAA-MM */
  start_month: string | null;
  responsibles: Person[];
}

export const listBranches = async () => {
  const { rows } = await pool.query<{ id: number; name: string; indicator_count: number }>(
    `SELECT u.id::int AS id, u.name, COUNT(i.id)::int AS indicator_count
       FROM public.helpdesk_asset_units u
       LEFT JOIN quality_indicators.branch_indicators bi ON bi.branch_id = u.id AND bi.is_active
       LEFT JOIN quality_indicators.indicators i ON i.id = bi.indicator_id AND i.is_active
      WHERE u.is_active GROUP BY u.id, u.name, u.sort_order ORDER BY u.sort_order, u.name`,
  );
  return rows;
};

/** Cuentas activas con permiso de captura, aunque lo reciban de un rol de otro módulo. */
export const listCandidates = async (): Promise<Candidate[]> => {
  const { rows } = await pool.query<Candidate>(
    `SELECT u.id AS user_id, u.full_name, u.email FROM public.users u
      WHERE u.is_active AND EXISTS (
        SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON r.id = ur.role_id AND r.is_active
          JOIN public.role_permissions rp ON rp.role_id = r.id
          JOIN public.permissions p ON p.id = rp.permission_id AND p.is_active
         WHERE ur.user_id = u.id AND ur.is_active AND UPPER(p.code) = $1)
      ORDER BY u.full_name`,
    [CAPTURE_PERMISSION],
  );
  return rows;
};

/** Responsables vigentes de cada indicador-unidad. */
export const loadResponsibles = async (branchIndicatorIds: number[]): Promise<Map<number, Person[]>> => {
  const { rows } = await pool.query<Person & { id: number }>(
    `SELECT rs.branch_indicator_id::int AS id, u.id AS user_id, u.full_name
       FROM quality_indicators.responsibles rs JOIN public.users u ON u.id = rs.user_id
      WHERE rs.revoked_at IS NULL AND rs.branch_indicator_id = ANY($1::bigint[]) ORDER BY u.full_name`,
    [branchIndicatorIds],
  );
  const out = new Map<number, Person[]>();
  for (const { id, ...person } of rows) out.set(id, [...(out.get(id) ?? []), person]);
  return out;
};

export const listBranchSettings = async (branchId: number): Promise<BranchSetting[]> => {
  const { rows } = await pool.query<Omit<BranchSetting, 'responsibles'>>(
    `SELECT i.id::int AS indicator_id, bi.id::int AS branch_indicator_id, COALESCE(bi.is_active, FALSE) AS is_active,
            bi.due_days::int AS due_days, to_char(bi.start_month, 'YYYY-MM') AS start_month
       FROM quality_indicators.indicators i
       LEFT JOIN quality_indicators.branch_indicators bi ON bi.indicator_id = i.id AND bi.branch_id = $1
      WHERE i.is_active ORDER BY i.number`,
    [branchId],
  );
  const people = await loadResponsibles(rows.flatMap((row) => row.branch_indicator_id ?? []));
  return rows.map((row) => ({ ...row, responsibles: people.get(row.branch_indicator_id ?? 0) ?? [] }));
};

const syncResponsibles = async (client: PoolClient, ids: number[], userIds: string[], actorId: string) => {
  await client.query(
    `UPDATE quality_indicators.responsibles SET revoked_at = NOW(), revoked_by_user_id = $3
      WHERE revoked_at IS NULL AND branch_indicator_id = ANY($1::bigint[]) AND NOT (user_id = ANY($2::uuid[]))`,
    [ids, userIds, actorId],
  );
  await client.query(
    `INSERT INTO quality_indicators.responsibles (branch_indicator_id, user_id, assigned_by_user_id)
     SELECT bi, person, $3 FROM unnest($1::bigint[]) AS bi CROSS JOIN unnest($2::uuid[]) AS person
     ON CONFLICT (branch_indicator_id, user_id) WHERE revoked_at IS NULL DO NOTHING`,
    [ids, userIds, actorId],
  );
};

/** Aplica el mismo cambio a uno o varios indicadores de la unidad (todo o nada). */
export const setBranchIndicators = async (userId: string, input: SetBranchIndicatorsInput): Promise<{ updated: number }> => {
  const indicatorIds = [...new Set(input.indicator_ids)];
  const people = input.responsible_ids && [...new Set(input.responsible_ids)];
  const [found, candidates] = await Promise.all([
    pool.query<{ branch: boolean; indicators: number }>(
      `SELECT EXISTS (SELECT 1 FROM public.helpdesk_asset_units WHERE id = $1 AND is_active) AS branch,
              (SELECT COUNT(*)::int FROM quality_indicators.indicators WHERE is_active AND id = ANY($2::bigint[])) AS indicators`,
      [input.branch_id, indicatorIds],
    ),
    people?.length ? listCandidates() : Promise.resolve([]),
  ]);
  if (!found.rows[0]!.branch) notFound('La unidad no existe o está inactiva.');
  if (found.rows[0]!.indicators !== indicatorIds.length) notFound('Algún indicador no existe o está inactivo.');

  const ids = await withTransaction(async (client) => {
    // Al incluir un indicador por primera vez se mide desde enero del año en curso.
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO quality_indicators.branch_indicators AS bi
              (branch_id, indicator_id, is_active, due_days, start_month, updated_by_user_id)
       SELECT $1, id, COALESCE($3::boolean, TRUE), $5::smallint, COALESCE($6::date, date_trunc('year', NOW())::date), $7
         FROM unnest($2::bigint[]) AS id
       ON CONFLICT (branch_id, indicator_id) DO UPDATE SET
         is_active = COALESCE($3::boolean, bi.is_active),
         due_days = CASE WHEN $4::boolean THEN $5::smallint ELSE bi.due_days END,
         start_month = COALESCE($6::date, bi.start_month),
         updated_at = NOW(), updated_by_user_id = $7
       RETURNING bi.id::int AS id`,
      [
        input.branch_id,
        indicatorIds,
        input.is_active ?? null,
        input.due_days !== undefined,
        input.due_days ?? null,
        input.start_month ? monthToDate(input.start_month) : null,
        userId,
      ],
    );
    const updated = rows.map((row) => row.id);
    if (people) {
      // Quien ya era responsable puede quedarse aunque hoy no tenga el permiso; alguien nuevo, no.
      const { rows: current } = await client.query<{ user_id: string }>(
        'SELECT DISTINCT user_id FROM quality_indicators.responsibles WHERE revoked_at IS NULL AND branch_indicator_id = ANY($1::bigint[])',
        [updated],
      );
      const allowed = new Set([...candidates, ...current].map((person) => person.user_id));
      if (people.some((id) => !allowed.has(id))) invalid('Algún responsable no está activo o no tiene el permiso para capturar indicadores.');
      await syncResponsibles(client, updated, people, userId);
    }
    return updated;
  });
  const { branch_id, indicator_ids: _ids, ...changes } = input;
  await Promise.all(
    ids.map((id) => auditIndicators(userId, 'QUALITY_INDICATOR_BRANCH_SET', 'quality_branch_indicator', id, { branch_id, ...changes })),
  );
  return { updated: ids.length };
};
