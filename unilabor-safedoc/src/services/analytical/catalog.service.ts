import pool from '../../config/db';
import type {
  CreateAnalyteInput,
  CreateSimpleCatalogInput,
  UpdateAnalyteInput,
  UpdateSimpleCatalogInput,
} from '../../schemas/analytical/catalog.schema';
import { conflict, invalid, isForeignKeyViolation, isUniqueViolation, notFound } from './analytical-errors';
import { auditAnalytical, buildUpdateSet } from './analytical-shared';

/** Catalogo general: areas, fuentes de especificacion y analitos. */

export interface SimpleCatalogRow {
  id: number;
  name: string;
  sort_order: number;
  is_active: boolean;
}

export interface AnalyteRow {
  id: number;
  name: string;
  area_id: number;
  area_name: string;
  measurement_unit: string | null;
  level_count: number;
  notes: string | null;
  is_active: boolean;
  branch_count: number;
}

export interface BranchRow {
  id: number;
  code: string;
  name: string;
  /** Analitos activos: hay algo que capturar. */
  active_analytes: number;
  /** Analitos asignados alguna vez, activos o no: hay historial que consultar. */
  assigned_analytes: number;
}

/** Tablas de catalogo simple permitidas (nunca se interpola entrada del usuario). */
export type SimpleCatalogKind = 'areas' | 'spec_sources';

const SIMPLE_LABEL: Record<SimpleCatalogKind, { noun: string; entity: string }> = {
  areas: { noun: 'el area', entity: 'analytical_area' },
  spec_sources: { noun: 'la fuente', entity: 'analytical_spec_source' },
};

const SIMPLE_COLUMNS = 'id::int AS id, name, sort_order::int AS sort_order, is_active';

export const listSimpleCatalog = async (kind: SimpleCatalogKind, includeInactive: boolean) => {
  const { rows } = await pool.query<SimpleCatalogRow>(
    `SELECT ${SIMPLE_COLUMNS} FROM analytical.${kind}
      ${includeInactive ? '' : 'WHERE is_active'} ORDER BY sort_order, name`,
  );
  return rows;
};

const getSimpleCatalogItem = async (kind: SimpleCatalogKind, id: number) => {
  const { rows } = await pool.query<SimpleCatalogRow>(
    `SELECT ${SIMPLE_COLUMNS} FROM analytical.${kind} WHERE id = $1`,
    [id],
  );
  return rows[0] ?? notFound(`No se encontro ${SIMPLE_LABEL[kind].noun}.`);
};

export const createSimpleCatalogItem = async (
  kind: SimpleCatalogKind,
  input: CreateSimpleCatalogInput,
  userId: string,
): Promise<SimpleCatalogRow> => {
  try {
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO analytical.${kind} (name, sort_order)
       VALUES ($1, COALESCE($2, (SELECT COALESCE(MAX(sort_order), 0) + 10 FROM analytical.${kind})))
       RETURNING id::int AS id`,
      [input.name, input.sort_order ?? null],
    );
    const created = await getSimpleCatalogItem(kind, rows[0]!.id);
    await auditAnalytical(userId, `${SIMPLE_LABEL[kind].entity}_created`, SIMPLE_LABEL[kind].entity, created.id, {
      name: created.name,
    });
    return created;
  } catch (error) {
    if (isUniqueViolation(error)) return conflict('Ya existe un registro con ese nombre.');
    throw error;
  }
};

export const updateSimpleCatalogItem = async (
  kind: SimpleCatalogKind,
  id: number,
  input: UpdateSimpleCatalogInput,
  userId: string,
): Promise<SimpleCatalogRow> => {
  await getSimpleCatalogItem(kind, id);
  const { sets, values } = buildUpdateSet(input);
  values.push(id);
  try {
    await pool.query(
      `UPDATE analytical.${kind} SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${values.length}`,
      values,
    );
  } catch (error) {
    if (isUniqueViolation(error)) return conflict('Ya existe un registro con ese nombre.');
    throw error;
  }
  const updated = await getSimpleCatalogItem(kind, id);
  await auditAnalytical(userId, `${SIMPLE_LABEL[kind].entity}_updated`, SIMPLE_LABEL[kind].entity, id, {
    changes: { ...input },
  });
  return updated;
};

/**
 * Elimina un area que nunca se uso. Con analitos (activos o no) o con registros
 * mensuales se conserva: es parte del historial y solo puede darse de baja.
 */
export const deleteArea = async (id: number, userId: string): Promise<{ id: number }> => {
  const area = await getSimpleCatalogItem('areas', id);
  let deleted: number | null;
  try {
    ({ rowCount: deleted } = await pool.query(
      `DELETE FROM analytical.areas ar
        WHERE ar.id = $1
          AND NOT EXISTS (SELECT 1 FROM analytical.analytes a WHERE a.area_id = ar.id)
          AND NOT EXISTS (SELECT 1 FROM analytical.monthly_closures c WHERE c.area_id = ar.id)`,
      [id],
    ));
  } catch (error) {
    // Se le asigno un analito justo al eliminarla.
    if (!isForeignKeyViolation(error)) throw error;
    deleted = 0;
  }
  if (!deleted) conflict('El área tiene analitos o registros mensuales: no se puede eliminar, solo dar de baja.');
  await auditAnalytical(userId, 'analytical_area_deleted', 'analytical_area', id, { name: area.name });
  return { id };
};

/** Sucursales activas (catalogo de unidades de Activos). */
export const listBranches = async (): Promise<BranchRow[]> => {
  const { rows } = await pool.query<BranchRow>(
    `SELECT u.id::int AS id, u.code, u.name,
            COUNT(ba.id) FILTER (WHERE ba.is_active)::int AS active_analytes,
            COUNT(ba.id)::int AS assigned_analytes
       FROM public.helpdesk_asset_units u
       LEFT JOIN analytical.branch_analytes ba ON ba.branch_id = u.id
      WHERE u.is_active
      GROUP BY u.id, u.code, u.name, u.sort_order
      ORDER BY u.sort_order, u.name`,
  );
  return rows;
};

const ANALYTE_SELECT = `
  SELECT a.id::int AS id, a.name, a.area_id::int AS area_id, ar.name AS area_name,
         a.measurement_unit, a.level_count::int AS level_count, a.notes, a.is_active,
         (SELECT COUNT(*)::int FROM analytical.branch_analytes ba
           WHERE ba.analyte_id = a.id AND ba.is_active) AS branch_count
    FROM analytical.analytes a
    JOIN analytical.areas ar ON ar.id = a.area_id`;

export const listAnalytes = async (includeInactive: boolean): Promise<AnalyteRow[]> => {
  const { rows } = await pool.query<AnalyteRow>(
    `${ANALYTE_SELECT} ${includeInactive ? '' : 'WHERE a.is_active'} ORDER BY ar.sort_order, a.name`,
  );
  return rows;
};

const getAnalyte = async (id: number): Promise<AnalyteRow> => {
  const { rows } = await pool.query<AnalyteRow>(`${ANALYTE_SELECT} WHERE a.id = $1`, [id]);
  return rows[0] ?? notFound('Analito no encontrado.');
};

const assertActiveArea = async (areaId: number) => {
  const { rows } = await pool.query('SELECT 1 FROM analytical.areas WHERE id = $1 AND is_active', [areaId]);
  if (!rows.length) invalid('El area no existe o esta inactiva.');
};

export const createAnalyte = async (input: CreateAnalyteInput, userId: string): Promise<AnalyteRow> => {
  await assertActiveArea(input.area_id);
  try {
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO analytical.analytes (name, area_id, measurement_unit, level_count, notes, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id::int AS id`,
      [input.name, input.area_id, input.measurement_unit ?? null, input.level_count, input.notes ?? null, userId],
    );
    const created = await getAnalyte(rows[0]!.id);
    await auditAnalytical(userId, 'analytical_analyte_created', 'analytical_analyte', created.id, {
      name: created.name,
    });
    return created;
  } catch (error) {
    if (isUniqueViolation(error)) return conflict('Ya existe un analito con ese nombre.');
    throw error;
  }
};

export const updateAnalyte = async (id: number, input: UpdateAnalyteInput, userId: string): Promise<AnalyteRow> => {
  const current = await getAnalyte(id);
  if (input.area_id !== undefined && input.area_id !== current.area_id) await assertActiveArea(input.area_id);
  const { sets, values } = buildUpdateSet(input);
  values.push(id);
  try {
    await pool.query(
      `UPDATE analytical.analytes SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${values.length}`,
      values,
    );
  } catch (error) {
    if (isUniqueViolation(error)) return conflict('Ya existe un analito con ese nombre.');
    throw error;
  }
  const updated = await getAnalyte(id);
  await auditAnalytical(userId, 'analytical_analyte_updated', 'analytical_analyte', id, { changes: { ...input } });
  return updated;
};
