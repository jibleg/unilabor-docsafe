import type { PoolClient } from 'pg';
import pool from '../../config/db';
import { auditAnalytical } from './analytical-shared';
import type { TrendSettings } from './performance-trend';

/** Criterio de tendencia vigente (un solo renglon; la migracion 20261213_01 lo siembra con 0.80 y 3 meses). */
export interface TrendSettingsRecord extends TrendSettings {
  updated_at: string;
  updated_by_name: string | null;
}

const DEFAULTS: TrendSettings = { index_threshold: 0.8, consecutive_months: 3 };

export const getTrendSettings = async (client?: PoolClient): Promise<TrendSettingsRecord> => {
  const { rows } = await (client ?? pool).query<TrendSettingsRecord>(
    `SELECT t.index_threshold::float8 AS index_threshold, t.consecutive_months::int AS consecutive_months,
            t.updated_at, u.full_name AS updated_by_name
       FROM analytical.trend_settings t LEFT JOIN public.users u ON u.id = t.updated_by_user_id
      WHERE t.id = 1`,
  );
  return rows[0] ?? { ...DEFAULTS, updated_at: new Date(0).toISOString(), updated_by_name: null };
};

/** Cambia el criterio. Aplica a las capturas que se guarden despues; los seguimientos ya creados no cambian. */
export const updateTrendSettings = async (input: TrendSettings, userId: string): Promise<TrendSettingsRecord> => {
  const before = await getTrendSettings();
  await pool.query(
    `INSERT INTO analytical.trend_settings (id, index_threshold, consecutive_months, updated_by_user_id, updated_at)
     VALUES (1, $1, $2, $3, NOW())
     ON CONFLICT (id) DO UPDATE
       SET index_threshold = EXCLUDED.index_threshold, consecutive_months = EXCLUDED.consecutive_months,
           updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = NOW()`,
    [input.index_threshold, input.consecutive_months, userId],
  );
  await auditAnalytical(userId, 'analytical_trend_settings_updated', 'analytical_trend_settings', 1, {
    before: { index_threshold: before.index_threshold, consecutive_months: before.consecutive_months },
    after: input,
  });
  return getTrendSettings();
};
