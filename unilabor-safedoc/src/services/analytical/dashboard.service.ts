import pool from '../../config/db';
import { notFound } from './analytical-errors';
import { monthToDate } from './analytical-shared';
import { getMonthResults, type SheetItem } from './capture.service';
import { MIN_ACCEPTABLE_SIGMA, formatRule, roundSigma, type AlertCode, type Conclusion, type SigmaLabel } from './performance-calc';

/**
 * Tablero anual del ANA-REG-053 (etapa 6): por sede y año, cada analito con su
 * sigma, sesgo e indices de cada mes, mas el resumen del año. Se calcula con la
 * misma hoja mensual que Resultados (sin tablas propias): lo que se ve aqui es
 * exactamente lo que dice el registro de cada mes.
 */

export interface DashboardLevel {
  level: number;
  sigma: number;
  bias: number;
  cv: number;
  te_index: number;
  conclusion: Conclusion;
  /** Datos capturados del nivel (para la gráfica de desviación estándar). */
  mean: number;
  group_mean: number;
  /** DE del laboratorio = CV × media / 100, en unidades del analito. */
  sd: number;
  mean_source: string;
  group_n: number | null;
  lot: string | null;
}

export interface DashboardCell {
  verdict: Conclusion;
  sigma: number;
  sigma_label: SigmaLabel;
  bias: number;
  cv: number;
  te: number;
  cv_index: number | null;
  bias_index: number | null;
  te_index: number;
  allowable_te: number;
  allowable_bias: number | null;
  allowable_cv: number | null;
  westgard: string;
  levels: DashboardLevel[];
  alerts: string[];
  /** Codigos de las alertas (para clasificar sin leer el texto). */
  alert_codes: AlertCode[];
  /** nonconformities_open: fichas de incumplimiento aun sin cerrar. */
  followups: { open: number; closed: number; nonconformities: number; nonconformities_open: number };
}

export interface DashboardAnalyte {
  branch_analyte_id: number;
  analyte_name: string;
  area_name: string;
  measurement_unit: string | null;
  level_count: number;
  is_active: boolean;
  /** AAAA-MM -> celda; los meses sin captura completa no aparecen. */
  months: Record<string, DashboardCell>;
  /** Meses con captura incompleta (hay datos pero faltan niveles). */
  partial_months: string[];
  /** AAAA-MM -> mes registrado sin datos (motivo y explicacion). */
  no_data_months: Record<string, DashboardNoData>;
}

export interface DashboardNoData {
  reason_label: string;
  explanation: string;
}

export interface DashboardMonth {
  month: string;
  analytes: number;
  /** Hay al menos un nivel capturado (o un analito registrado sin datos) ese mes. */
  captured: boolean;
  /** Analitos registrados sin datos ese mes. */
  no_data: number;
  evaluated: number;
  acceptable: number;
  rejected: number;
  sigma_below_4: number;
  /** Analitos evaluados del mes por categoria de sigma (Excelente ... Inaceptable). */
  sigma_bands: Record<SigmaLabel, number>;
  closures: { area_name: string; status: 'NONE' | 'SIGNING' | 'CLOSED' }[];
}

export const SIGMA_BANDS: readonly SigmaLabel[] = ['Excelente', 'Muy bueno', 'Bueno', 'Pobre', 'Inaceptable'];
const emptyBands = (): Record<SigmaLabel, number> =>
  Object.fromEntries(SIGMA_BANDS.map((band) => [band, 0])) as Record<SigmaLabel, number>;

export interface AnnualDashboard {
  branch: { id: number; name: string };
  year: number;
  /** Meses del año ya transcurridos o en curso (AAAA-MM). */
  months: string[];
  analytes: DashboardAnalyte[];
  by_month: DashboardMonth[];
  totals: {
    evaluated: number;
    acceptable: number;
    rejected: number;
    sigma_below_4: number;
    followups_open: number;
    followups_closed: number;
    nonconformities: number;
    closed_records: number;
    expected_records: number;
  };
}

const monthsOf = (year: number): string[] => {
  const current = new Date().toISOString().slice(0, 7);
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((m) => m <= current);
};

const toCell = (item: SheetItem): DashboardCell | null => {
  const perf = item.performance;
  if (!perf || item.status !== 'complete' || !item.limit) return null;
  const u = perf.unified;
  return {
    verdict: perf.verdict,
    sigma: roundSigma(u.sigma),
    sigma_label: perf.sigma_label,
    bias: u.bias,
    cv: u.cv,
    te: u.te,
    cv_index: u.cv_index,
    bias_index: u.bias_index,
    te_index: u.te_index,
    allowable_te: item.limit.allowable_te,
    allowable_bias: item.limit.allowable_bias,
    allowable_cv: item.limit.allowable_cv,
    westgard: formatRule(perf.westgard),
    levels: perf.levels.map((l) => {
      const saved = item.levels.find((s) => s.level === l.level);
      const mean = saved?.mean ?? 0;
      return {
        level: l.level,
        sigma: roundSigma(l.sigma),
        bias: l.bias,
        cv: l.cv,
        te_index: l.te_index,
        conclusion: l.te_conclusion,
        mean,
        group_mean: saved?.group_mean ?? 0,
        sd: (l.cv * Math.abs(mean)) / 100,
        mean_source: saved?.mean_source ?? '',
        group_n: saved?.group_n ?? null,
        lot: saved?.lot ?? null,
      };
    }),
    alerts: perf.alerts.map((a) => a.message),
    alert_codes: perf.alerts.map((a) => a.code),
    followups: {
      open: item.followups.filter((f) => f.status !== 'CLOSED').length,
      closed: item.followups.filter((f) => f.status === 'CLOSED').length,
      nonconformities: item.followups.filter((f) => f.kind === 'NONCONFORMITY').length,
      nonconformities_open: item.followups.filter((f) => f.kind === 'NONCONFORMITY' && f.status !== 'CLOSED').length,
    },
  };
};

const loadClosureStates = async (branchId: number, year: number) => {
  const { rows } = await pool.query<{ month: string; area_name: string; status: 'SIGNING' | 'CLOSED' }>(
    `SELECT to_char(c.period_month, 'YYYY-MM') AS month, a.name AS area_name, c.status
       FROM analytical.monthly_closures c JOIN analytical.areas a ON a.id = c.area_id
      WHERE c.branch_id = $1 AND c.status <> 'REOPENED'
        AND c.period_month >= $2::date AND c.period_month < ($2::date + INTERVAL '1 year')`,
    [branchId, monthToDate(`${year}-01`)],
  );
  return rows;
};

/** Tablero del año: una consulta mensual en paralelo (la BD esta en otro servidor). */
export const getAnnualDashboard = async (branchId: number, year: number): Promise<AnnualDashboard> => {
  const { rows: branches } = await pool.query<{ name: string }>('SELECT name FROM public.helpdesk_asset_units WHERE id = $1', [branchId]);
  if (!branches[0]) notFound('Sucursal no encontrada.');
  const months = monthsOf(year);
  const [sheets, closures] = await Promise.all([
    Promise.all(months.map((month) => getMonthResults(branchId, month))),
    loadClosureStates(branchId, year),
  ]);

  const analytes = new Map<number, DashboardAnalyte>();
  const byMonth: DashboardMonth[] = [];
  const totals = {
    evaluated: 0,
    acceptable: 0,
    rejected: 0,
    sigma_below_4: 0,
    followups_open: 0,
    followups_closed: 0,
    nonconformities: 0,
    closed_records: 0,
    expected_records: 0,
  };

  months.forEach((month, index) => {
    const items = sheets[index] ?? [];
    const summary: DashboardMonth = {
      month,
      analytes: items.length,
      captured: items.some((i) => i.levels.length > 0 || i.no_data !== null),
      no_data: items.filter((i) => i.no_data !== null).length,
      evaluated: 0,
      acceptable: 0,
      rejected: 0,
      sigma_below_4: 0,
      sigma_bands: emptyBands(),
      closures: [],
    };
    for (const item of items) {
      const row = analytes.get(item.branch_analyte_id) ?? {
        branch_analyte_id: item.branch_analyte_id,
        analyte_name: item.analyte_name,
        area_name: item.area_name,
        measurement_unit: item.measurement_unit,
        level_count: item.level_count,
        is_active: item.is_active,
        months: {},
        partial_months: [],
        no_data_months: {},
      };
      row.is_active = item.is_active;
      analytes.set(item.branch_analyte_id, row);
      if (item.status === 'partial') row.partial_months.push(month);
      if (item.no_data) row.no_data_months[month] = { reason_label: item.no_data.reason_label, explanation: item.no_data.explanation };
      const cell = toCell(item);
      if (!cell) continue;
      row.months[month] = cell;
      summary.evaluated += 1;
      if (cell.verdict === 'A') summary.acceptable += 1;
      else summary.rejected += 1;
      if (cell.sigma < MIN_ACCEPTABLE_SIGMA) summary.sigma_below_4 += 1;
      summary.sigma_bands[cell.sigma_label] += 1;
      totals.followups_open += cell.followups.open;
      totals.followups_closed += cell.followups.closed;
      totals.nonconformities += cell.followups.nonconformities;
    }
    const areas = [...new Set(items.map((i) => i.area_name))];
    summary.closures = areas.map((area_name) => ({
      area_name,
      status: closures.find((c) => c.month === month && c.area_name === area_name)?.status ?? 'NONE',
    }));
    totals.evaluated += summary.evaluated;
    totals.acceptable += summary.acceptable;
    totals.rejected += summary.rejected;
    totals.sigma_below_4 += summary.sigma_below_4;
    // Solo cuentan como registros por firmar los meses ya terminados que tienen captura.
    if (summary.captured && month < new Date().toISOString().slice(0, 7)) {
      totals.expected_records += summary.closures.length;
      totals.closed_records += summary.closures.filter((c) => c.status === 'CLOSED').length;
    }
    byMonth.push(summary);
  });

  return {
    branch: { id: branchId, name: branches[0]!.name },
    year,
    months,
    analytes: [...analytes.values()].sort(
      (a, b) => a.area_name.localeCompare(b.area_name, 'es') || a.analyte_name.localeCompare(b.analyte_name, 'es'),
    ),
    by_month: byMonth,
    totals,
  };
};
