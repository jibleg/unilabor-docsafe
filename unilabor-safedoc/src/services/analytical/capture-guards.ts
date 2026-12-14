import pool from '../../config/db';
import { getUserAccessSnapshot } from '../permission.service';
import { invalid } from './analytical-errors';

/** Reglas comunes de la captura mensual y del registro de mes sin datos. */

const MANAGE_PERMISSION = 'ANALYTICAL.CATALOG.MANAGE';

/** Quien administra el catalogo captura (y justifica) cualquier analito. */
export const canManageAll = async (userId: string) =>
  (await getUserAccessSnapshot(userId)).permissions.includes(MANAGE_PERMISSION);

export const assertMonthNotFuture = (month: string) => {
  const current = new Date().toISOString().slice(0, 7);
  if (month > current) invalid('Ese mes aún no ocurre.');
};

/** Analitos cuyo ANA-REG-053 (sede, area, mes) esta en firma o cerrado (etapa 5). */
export const loadLockedIds = async (ids: number[], monthDate: string): Promise<Set<number>> => {
  if (!ids.length) return new Set();
  const { rows } = await pool.query<{ id: number }>(
    `SELECT ba.id::int AS id
       FROM analytical.branch_analytes ba
       JOIN analytical.analytes a ON a.id = ba.analyte_id
       JOIN analytical.monthly_closures c
         ON c.branch_id = ba.branch_id AND c.area_id = a.area_id AND c.period_month = $2::date AND c.status <> 'REOPENED'
      WHERE ba.id = ANY($1::bigint[])`,
    [ids, monthDate],
  );
  return new Set(rows.map((r) => r.id));
};

/** Analitos-sucursal de la lista que el usuario tiene asignados como quimico. */
export const assignedIds = async (userId: string, ids: number[]): Promise<Set<number>> => {
  if (!ids.length) return new Set();
  const { rows } = await pool.query<{ id: number }>(
    `SELECT branch_analyte_id::int AS id FROM analytical.branch_analyte_analysts
      WHERE user_id = $1 AND revoked_at IS NULL AND branch_analyte_id = ANY($2::bigint[])`,
    [userId, ids],
  );
  return new Set(rows.map((r) => r.id));
};
