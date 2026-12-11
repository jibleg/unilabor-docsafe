import pool from '../../config/db';
import type {
  CreateBranchAnalytesInput,
  CreateLimitInput,
  UpdateBranchAnalyteInput,
  UpdateLimitInput,
} from '../../schemas/analytical/catalog.schema';
import { conflict, invalid, isUniqueViolation, notFound } from './analytical-errors';
import { auditAnalytical, buildUpdateSet, monthToDate } from './analytical-shared';

/** Analitos por sucursal (y equipo) y sus limites permitidos con vigencia. */

export interface LimitRow {
  id: number;
  branch_analyte_id: number;
  source_id: number;
  source_name: string;
  valid_from: string; // AAAA-MM
  allowable_cv: number | null;
  allowable_bias: number | null;
  allowable_te: number;
  notes: string | null;
  created_at: string;
}

export interface AnalystRef {
  user_id: string;
  full_name: string;
}

export interface BranchAnalyteRow {
  id: number;
  analyte_id: number;
  analyte_name: string;
  area_id: number;
  area_name: string;
  measurement_unit: string | null;
  level_count: number;
  branch_id: number;
  branch_name: string;
  asset_id: number | null;
  asset_label: string | null;
  is_active: boolean;
  current_limit: LimitRow | null;
  limit_count: number;
  analysts: AnalystRef[];
}

export interface AssetOption {
  id: number;
  label: string;
}

const LIMIT_COLUMNS = `l.id::int AS id, l.branch_analyte_id::int AS branch_analyte_id,
  l.source_id::int AS source_id, s.name AS source_name, to_char(l.valid_from, 'YYYY-MM') AS valid_from,
  l.allowable_cv::float8 AS allowable_cv, l.allowable_bias::float8 AS allowable_bias,
  l.allowable_te::float8 AS allowable_te, l.notes, l.created_at`;

const ASSET_LABEL = `NULLIF(CONCAT_WS(' · ', ast.asset_code, ast.name, ast.model), '')`;

const BRANCH_ANALYTE_SELECT = `
  SELECT ba.id::int AS id, a.id::int AS analyte_id, a.name AS analyte_name,
         ar.id::int AS area_id, ar.name AS area_name, a.measurement_unit, a.level_count::int AS level_count,
         u.id::int AS branch_id, u.name AS branch_name,
         ba.asset_id::int AS asset_id, ${ASSET_LABEL} AS asset_label, ba.is_active,
         cur.limit_json AS current_limit,
         (SELECT COUNT(*)::int FROM analytical.branch_analyte_limits x WHERE x.branch_analyte_id = ba.id) AS limit_count,
         COALESCE((
           SELECT json_agg(json_build_object('user_id', us.id, 'full_name', us.full_name) ORDER BY us.full_name)
             FROM analytical.branch_analyte_analysts aa
             JOIN public.users us ON us.id = aa.user_id
            WHERE aa.branch_analyte_id = ba.id AND aa.revoked_at IS NULL
         ), '[]'::json) AS analysts
    FROM analytical.branch_analytes ba
    JOIN analytical.analytes a ON a.id = ba.analyte_id
    JOIN analytical.areas ar ON ar.id = a.area_id
    JOIN public.helpdesk_asset_units u ON u.id = ba.branch_id
    LEFT JOIN public.helpdesk_assets ast ON ast.id = ba.asset_id
    LEFT JOIN LATERAL (
      SELECT row_to_json(lim) AS limit_json FROM (
        SELECT ${LIMIT_COLUMNS}
          FROM analytical.branch_analyte_limits l
          JOIN analytical.spec_sources s ON s.id = l.source_id
         WHERE l.branch_analyte_id = ba.id AND l.valid_from <= date_trunc('month', CURRENT_DATE)
         ORDER BY l.valid_from DESC LIMIT 1
      ) lim
    ) cur ON TRUE`;

export const listBranchAnalytes = async (
  branchId: number | undefined,
  includeInactive: boolean,
): Promise<BranchAnalyteRow[]> => {
  const where: string[] = [];
  const values: unknown[] = [];
  if (branchId) {
    values.push(branchId);
    where.push(`ba.branch_id = $${values.length}`);
  }
  if (!includeInactive) where.push('ba.is_active');
  const { rows } = await pool.query<BranchAnalyteRow>(
    `${BRANCH_ANALYTE_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY u.sort_order, ar.sort_order, a.name, asset_label NULLS FIRST`,
    values,
  );
  return rows;
};

export const getBranchAnalyte = async (id: number): Promise<BranchAnalyteRow> => {
  const { rows } = await pool.query<BranchAnalyteRow>(`${BRANCH_ANALYTE_SELECT} WHERE ba.id = $1`, [id]);
  return rows[0] ?? notFound('El analito no esta asignado a esa sucursal.');
};

/** Valida que el equipo exista, este activo y pertenezca a la sucursal. */
const assertAssetInBranch = async (assetId: number | null | undefined, branchId: number) => {
  if (!assetId) return;
  const { rows } = await pool.query<{ unit_id: number | null }>(
    'SELECT unit_id::int AS unit_id FROM public.helpdesk_assets WHERE id = $1 AND is_active',
    [assetId],
  );
  if (!rows.length) invalid('El equipo no existe o esta dado de baja.');
  if (rows[0]!.unit_id !== branchId) invalid('El equipo no pertenece a esa sucursal.');
};

/** Asigna uno o varios analitos a una sucursal; reactiva los que estaban dados de baja. */
export const createBranchAnalytes = async (
  input: CreateBranchAnalytesInput,
  userId: string,
): Promise<BranchAnalyteRow[]> => {
  const { rows: branch } = await pool.query(
    'SELECT 1 FROM public.helpdesk_asset_units WHERE id = $1 AND is_active',
    [input.branch_id],
  );
  if (!branch.length) invalid('La sucursal no existe o esta inactiva.');
  await assertAssetInBranch(input.asset_id, input.branch_id);

  const analyteIds = [...new Set(input.analyte_ids)];
  const { rows: active } = await pool.query<{ id: number }>(
    'SELECT id::int AS id FROM analytical.analytes WHERE id = ANY($1::bigint[]) AND is_active',
    [analyteIds],
  );
  if (active.length !== analyteIds.length) invalid('Uno o mas analitos no existen o estan inactivos.');

  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO analytical.branch_analytes (analyte_id, branch_id, asset_id, created_by_user_id)
     SELECT x, $2, $3, $4 FROM unnest($1::bigint[]) AS x
     ON CONFLICT (analyte_id, branch_id, COALESCE(asset_id, 0))
       DO UPDATE SET is_active = TRUE, updated_at = NOW()
     RETURNING id::int AS id`,
    [analyteIds, input.branch_id, input.asset_id ?? null, userId],
  );
  for (const row of rows) {
    await auditAnalytical(userId, 'analytical_branch_analyte_assigned', 'analytical_branch_analyte', row.id, {
      branch_id: input.branch_id,
      asset_id: input.asset_id ?? null,
    });
  }
  return Promise.all(rows.map((row) => getBranchAnalyte(row.id)));
};

export const updateBranchAnalyte = async (
  id: number,
  input: UpdateBranchAnalyteInput,
  userId: string,
): Promise<BranchAnalyteRow> => {
  const current = await getBranchAnalyte(id);
  if (input.asset_id !== undefined) await assertAssetInBranch(input.asset_id, current.branch_id);
  const { sets, values } = buildUpdateSet(input);
  values.push(id);
  try {
    await pool.query(
      `UPDATE analytical.branch_analytes SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${values.length}`,
      values,
    );
  } catch (error) {
    if (isUniqueViolation(error)) return conflict('Ese analito ya esta asignado a ese equipo en la sucursal.');
    throw error;
  }
  await auditAnalytical(userId, 'analytical_branch_analyte_updated', 'analytical_branch_analyte', id, {
    changes: { ...input },
  });
  return getBranchAnalyte(id);
};

/** Equipos activos de una sucursal, para elegir donde corre el analito. */
export const listBranchAssets = async (branchId: number): Promise<AssetOption[]> => {
  const { rows } = await pool.query<AssetOption>(
    `SELECT ast.id::int AS id, ${ASSET_LABEL} AS label
       FROM public.helpdesk_assets ast
      WHERE ast.unit_id = $1 AND ast.is_active
      ORDER BY ast.name, ast.asset_code`,
    [branchId],
  );
  return rows;
};

// Limites --------------------------------------------------------------------

export const listLimits = async (branchAnalyteId: number): Promise<LimitRow[]> => {
  await getBranchAnalyte(branchAnalyteId);
  const { rows } = await pool.query<LimitRow>(
    `SELECT ${LIMIT_COLUMNS} FROM analytical.branch_analyte_limits l
       JOIN analytical.spec_sources s ON s.id = l.source_id
      WHERE l.branch_analyte_id = $1 ORDER BY l.valid_from DESC`,
    [branchAnalyteId],
  );
  return rows;
};

const getLimit = async (id: number): Promise<LimitRow> => {
  const { rows } = await pool.query<LimitRow>(
    `SELECT ${LIMIT_COLUMNS} FROM analytical.branch_analyte_limits l
       JOIN analytical.spec_sources s ON s.id = l.source_id WHERE l.id = $1`,
    [id],
  );
  return rows[0] ?? notFound('Limite no encontrado.');
};

const assertActiveSource = async (sourceId: number) => {
  const { rows } = await pool.query('SELECT 1 FROM analytical.spec_sources WHERE id = $1 AND is_active', [sourceId]);
  if (!rows.length) invalid('La fuente no existe o esta inactiva.');
};

export const createLimit = async (
  branchAnalyteId: number,
  input: CreateLimitInput,
  userId: string,
): Promise<LimitRow> => {
  await getBranchAnalyte(branchAnalyteId);
  await assertActiveSource(input.source_id);
  try {
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO analytical.branch_analyte_limits
         (branch_analyte_id, source_id, valid_from, allowable_cv, allowable_bias, allowable_te, notes,
          created_by_user_id, updated_by_user_id)
       VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $8) RETURNING id::int AS id`,
      [
        branchAnalyteId,
        input.source_id,
        monthToDate(input.valid_from),
        input.allowable_cv,
        input.allowable_bias,
        input.allowable_te,
        input.notes ?? null,
        userId,
      ],
    );
    const created = await getLimit(rows[0]!.id);
    await auditAnalytical(userId, 'analytical_limit_created', 'analytical_limit', created.id, { ...created });
    return created;
  } catch (error) {
    if (isUniqueViolation(error)) return conflict('Ya hay un limite con vigencia desde ese mes; editelo.');
    throw error;
  }
};

/**
 * Corrige un limite. La vigencia no cambia: para un cambio de criterio se da de
 * alta un limite nuevo desde el mes que aplique, y el anterior queda de historia.
 */
export const updateLimit = async (id: number, input: UpdateLimitInput, userId: string): Promise<LimitRow> => {
  const before = await getLimit(id);
  if (input.source_id !== undefined) await assertActiveSource(input.source_id);
  const { sets, values } = buildUpdateSet(input);
  values.push(userId, id);
  await pool.query(
    `UPDATE analytical.branch_analyte_limits
        SET ${sets.join(', ')}, updated_by_user_id = $${values.length - 1}, updated_at = NOW()
      WHERE id = $${values.length}`,
    values,
  );
  const after = await getLimit(id);
  await auditAnalytical(userId, 'analytical_limit_updated', 'analytical_limit', id, { before, after });
  return after;
};
