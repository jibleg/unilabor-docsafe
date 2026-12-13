/**
 * Tendencia de un nivel a lo largo de los meses (etapa 4, decision del 13-dic-2026).
 * Funcion pura, sin BD.
 *
 * Hay tendencia en el nivel L del mes M cuando en los N meses seguidos que
 * terminan en M (todos capturados) el mismo indice queda en o arriba del umbral:
 *   ICV = CV / CVp, IET = ET / ETp, IS = |sesgo| / Sp con el sesgo siempre del
 *   mismo lado (todos positivos o todos negativos).
 * Un indice sin limite (CVp o Sp vacios) no forma tendencia. El indice se
 * compara redondeado a 2 decimales, como se ve en el registro.
 */
import type { IndexCode, LevelResult, PerformanceAlert, TrendDetail } from './performance-calc';

export interface TrendSettings {
  index_threshold: number;
  consecutive_months: number;
}

export interface MonthLevels {
  /** AAAA-MM */
  month: string;
  levels: LevelResult[];
}

const INDEX_LABEL: Record<IndexCode, string> = { ICV: 'ICV', IS: 'IS', IET: 'IET' };

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const nextMonth = (month: string): string => {
  const [year, mon] = month.split('-').map(Number) as [number, number];
  const date = new Date(Date.UTC(year, mon, 1));
  return date.toISOString().slice(0, 7);
};

const consecutive = (months: string[]) => months.every((month, i) => i === 0 || nextMonth(months[i - 1]!) === month);

const indexValue = (level: LevelResult, code: IndexCode): number | null =>
  code === 'ICV' ? level.cv_index : code === 'IS' ? level.bias_index : level.te_index;

const fmt = (value: number) => value.toFixed(2);

/**
 * Alertas TREND del ultimo mes de `history` (orden cronologico; puede traer
 * meses de mas al inicio o huecos: solo cuentan los N ultimos y deben ser seguidos).
 */
export const trendAlerts = (history: MonthLevels[], settings: TrendSettings): PerformanceAlert[] => {
  const n = settings.consecutive_months;
  const window = [...history].sort((a, b) => a.month.localeCompare(b.month)).slice(-n);
  if (window.length < n || !consecutive(window.map((m) => m.month))) return [];
  const months = window.map((m) => m.month);
  const threshold = settings.index_threshold;
  const alerts: PerformanceAlert[] = [];

  for (const current of window[n - 1]!.levels) {
    const series = window.map((m) => m.levels.find((l) => l.level === current.level));
    if (series.some((l) => !l)) continue;
    const levels = series as LevelResult[];
    const values: Partial<Record<IndexCode, number[]>> = {};
    const indices: IndexCode[] = [];
    for (const code of ['ICV', 'IS', 'IET'] as IndexCode[]) {
      const raw = levels.map((l) => indexValue(l, code));
      if (raw.some((v) => v === null)) continue;
      const nums = raw as number[];
      if (!nums.every((v) => round2(v) >= threshold)) continue;
      if (code === 'IS') {
        const signs = new Set(levels.map((l) => Math.sign(l.bias)));
        if (signs.size !== 1 || signs.has(0)) continue;
      }
      indices.push(code);
      values[code] = nums;
    }
    if (!indices.length) continue;
    const trend: TrendDetail = { indices, months, values, threshold };
    const parts = indices.map((code) => `${INDEX_LABEL[code]} ${values[code]!.map(fmt).join(' → ')}`);
    const side = indices.includes('IS') ? (current.bias > 0 ? ' (sesgo positivo)' : ' (sesgo negativo)') : '';
    alerts.push({
      code: 'TREND',
      level: current.level,
      trend,
      message: `Nivel ${current.level}: tendencia, ${n} meses seguidos con índice de ${fmt(threshold)} o más — ${parts.join('; ')}${side}.`,
    });
  }
  return alerts;
};
