import pool from '../../config/db';
import { getUserAccessSnapshot } from '../permission.service';
import { forbidden } from './analytical-errors';
import { monthToDate } from './analytical-shared';

/**
 * Historial de correcciones de la captura de un analito en un mes: la captura
 * original de cada nivel y cada correccion (que cambio, quien, cuando y por que)
 * desde analytical.level_result_changes, que nunca se borra.
 *
 * Lo ve quien consulta resultados (READ) o administra el catalogo; un quimico
 * sin READ, solo en los analitos que tiene asignados.
 */

export const CHANGE_FIELDS = ['cv', 'mean', 'group_mean', 'mean_source', 'group_n', 'lot', 'notes'] as const;
export type ChangeField = (typeof CHANGE_FIELDS)[number];

export interface FieldChange {
  field: ChangeField;
  before: string | number | null;
  after: string | number | null;
}

export interface CaptureChange {
  id: number;
  level: number;
  changed_at: string;
  changed_by_name: string | null;
  reason: string | null;
  fields: FieldChange[];
}

export interface CaptureLevelOrigin {
  level: number;
  captured_at: string;
  captured_by_name: string | null;
}

export interface CaptureHistory {
  levels: CaptureLevelOrigin[];
  changes: CaptureChange[];
}

type Values = Partial<Record<ChangeField, unknown>>;

const normalize = (value: unknown): string | number | null => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') return value;
  const asNumber = typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
  return Number.isFinite(asNumber) ? asNumber : String(value);
};

/** Campos que cambiaron entre dos capturas guardadas, en el orden de la rejilla. */
export const diffValues = (previous: Values, next: Values): FieldChange[] =>
  CHANGE_FIELDS.flatMap((field) => {
    const before = normalize(previous[field]);
    const after = normalize(next[field]);
    return before === after ? [] : [{ field, before, after }];
  });

/** Ven el historial de cualquier analito; los demás, solo el de los suyos. */
const READERS = ['ANALYTICAL.RECORDS.READ', 'ANALYTICAL.DASHBOARD.READ', 'ANALYTICAL.CATALOG.MANAGE'];

const assertCanSee = async (userId: string, branchAnalyteId: number) => {
  const { permissions } = await getUserAccessSnapshot(userId);
  if (READERS.some((code) => permissions.includes(code))) return;
  const { rows } = await pool.query(
    `SELECT 1 FROM analytical.branch_analyte_analysts
      WHERE branch_analyte_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
    [branchAnalyteId, userId],
  );
  if (!rows.length) forbidden('No tiene asignado este analito.');
};

export const getCaptureHistory = async (userId: string, branchAnalyteId: number, month: string): Promise<CaptureHistory> => {
  await assertCanSee(userId, branchAnalyteId);
  const monthDate = monthToDate(month);
  const { rows: levels } = await pool.query<{ level: number; captured_at: Date; captured_by_name: string | null }>(
    `SELECT r.level::int AS level, r.captured_at, u.full_name AS captured_by_name
       FROM analytical.level_results r LEFT JOIN public.users u ON u.id = r.captured_by_user_id
      WHERE r.branch_analyte_id = $1 AND r.period_month = $2::date
      ORDER BY r.level`,
    [branchAnalyteId, monthDate],
  );
  const { rows: changes } = await pool.query<{
    id: number;
    level: number;
    changed_at: Date;
    changed_by_name: string | null;
    reason: string | null;
    previous_values: Values;
    new_values: Values;
  }>(
    `SELECT c.id::int AS id, r.level::int AS level, c.changed_at, u.full_name AS changed_by_name, c.reason,
            c.previous_values, c.new_values
       FROM analytical.level_result_changes c
       JOIN analytical.level_results r ON r.id = c.level_result_id
       LEFT JOIN public.users u ON u.id = c.changed_by_user_id
      WHERE r.branch_analyte_id = $1 AND r.period_month = $2::date
      ORDER BY c.changed_at DESC, c.id DESC`,
    [branchAnalyteId, monthDate],
  );
  return {
    levels: levels.map((l) => ({ ...l, captured_at: l.captured_at.toISOString() })),
    changes: changes.map((c) => ({
      id: c.id,
      level: c.level,
      changed_at: c.changed_at.toISOString(),
      changed_by_name: c.changed_by_name,
      reason: c.reason,
      fields: diffValues(c.previous_values, c.new_values),
    })),
  };
};
