import type { AlertCode, DashboardMonth, OverviewCell, SigmaLabelText } from '../../../api/service.api-analytical';

/**
 * Cálculos del panorama (funciones puras, sin React): resumen de un conjunto de
 * analitos en el mes de corte y en el año, distribución de sigma, analitos que
 * requieren atención y puntos de la gráfica de decisión del método. Sirven igual
 * para todas las sedes, una sede o un área: solo cambia el conjunto de analitos.
 */

export const SIGMA_BANDS: readonly SigmaLabelText[] = ['Excelente', 'Muy bueno', 'Bueno', 'Pobre', 'Inaceptable'];

/**
 * Escala divergente validada (azul = sigma alta, gris = 4–5, rojo = baja):
 * separa los cinco tonos también con daltonismo. El gris es el punto neutro.
 */
export const SIGMA_BAND_COLOR: Record<SigmaLabelText, string> = {
  Excelente: '#1757ac',
  'Muy bueno': '#519ced',
  Bueno: '#adadad',
  Pobre: '#ec6f2d',
  Inaceptable: '#b91c1c',
};

export const SIGMA_BAND_RANGE: Record<SigmaLabelText, string> = {
  Excelente: 'σ > 6',
  'Muy bueno': 'σ 5–6',
  Bueno: 'σ 4–5',
  Pobre: 'σ 3–4',
  Inaceptable: 'σ ≤ 3',
};

/** Lo mínimo que el panorama necesita de un analito (lo cumplen OverviewAnalyte y DashboardAnalyte). */
export interface ScopeAnalyte {
  branch_analyte_id: number;
  analyte_name: string;
  area_name: string;
  is_active: boolean;
  months: Record<string, OverviewCell>;
  branch_id?: number;
  branch_name?: string;
}

export type Bands = Record<SigmaLabelText, number>;

export const emptyBands = (): Bands => ({ Excelente: 0, 'Muy bueno': 0, Bueno: 0, Pobre: 0, Inaceptable: 0 });

/** Último mes del año con al menos un analito evaluado (null si ninguno). */
export const latestEvaluatedMonth = (analytes: ScopeAnalyte[], months: string[]): string | null =>
  [...months].reverse().find((m) => analytes.some((a) => a.months[m])) ?? null;

/**
 * Mes de corte por defecto: el último mes YA TERMINADO con algo evaluado (la
 * revisión se hace sobre meses cerrados); el mes en curso solo si no hay otro.
 */
export const defaultCutMonth = (analytes: ScopeAnalyte[], months: string[], today = new Date()): string | null => {
  const current = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  return latestEvaluatedMonth(analytes, months.filter((m) => m < current)) ?? latestEvaluatedMonth(analytes, months);
};

export const previousOf = (months: string[], month: string): string | null => {
  const index = months.indexOf(month);
  return index > 0 ? months[index - 1]! : null;
};

export const bandsFor = (analytes: ScopeAnalyte[], month: string): Bands => {
  const bands = emptyBands();
  for (const a of analytes) {
    const cell = a.months[month];
    if (cell) bands[cell.sigma_label] += 1;
  }
  return bands;
};

export interface ScopeSummary {
  /** Analitos activos del conjunto. */
  active: number;
  /** Mes de corte */
  evaluated: number;
  acceptable: number;
  sigmaBelow4: number;
  bands: Bands;
  /** Año */
  yearEvaluated: number;
  yearAcceptable: number;
  followupsOpen: number;
  /** Fichas de incumplimiento sin cerrar. */
  nonconformities: number;
}

export const summarize = (analytes: ScopeAnalyte[], months: string[], month: string | null): ScopeSummary => {
  const summary: ScopeSummary = {
    active: analytes.filter((a) => a.is_active).length,
    evaluated: 0,
    acceptable: 0,
    sigmaBelow4: 0,
    bands: emptyBands(),
    yearEvaluated: 0,
    yearAcceptable: 0,
    followupsOpen: 0,
    nonconformities: 0,
  };
  for (const a of analytes) {
    for (const m of months) {
      const cell = a.months[m];
      if (!cell) continue;
      summary.yearEvaluated += 1;
      if (cell.verdict === 'A') summary.yearAcceptable += 1;
      summary.followupsOpen += cell.followups.open;
      summary.nonconformities += cell.followups.nonconformities_open;
      if (m !== month) continue;
      summary.evaluated += 1;
      if (cell.verdict === 'A') summary.acceptable += 1;
      if (cell.sigma < 4) summary.sigmaBelow4 += 1;
      summary.bands[cell.sigma_label] += 1;
    }
  }
  return summary;
};

export const pctOf = (part: number, whole: number): number | null => (whole ? Math.round((part / whole) * 100) : null);

// Detalle de las tarjetas -------------------------------------------------------

export type ScopeDetailKind = 'acceptable' | 'sigmaBelow4' | 'evaluated';

/**
 * Analitos detrás de la cifra de una tarjeta en el mes de corte, primero los que
 * piden atención: no aceptables y de menor sigma, o los que faltan por evaluar.
 */
export const scopeDetail = (analytes: ScopeAnalyte[], month: string, kind: ScopeDetailKind): ScopeAnalyte[] => {
  const sigma = (a: ScopeAnalyte) => a.months[month]?.sigma ?? -Infinity;
  const rejected = (a: ScopeAnalyte) => Number(a.months[month]?.verdict === 'R');
  const bySigma = (a: ScopeAnalyte, b: ScopeAnalyte) => (sigma(a) === sigma(b) ? 0 : sigma(a) - sigma(b));
  const byName = (a: ScopeAnalyte, b: ScopeAnalyte) => a.analyte_name.localeCompare(b.analyte_name, 'es');
  const evaluated = analytes.filter((a) => a.months[month]);
  if (kind === 'sigmaBelow4') return evaluated.filter((a) => sigma(a) < 4).sort(bySigma);
  if (kind === 'acceptable') return evaluated.sort((a, b) => rejected(b) - rejected(a) || bySigma(a, b));
  return [...analytes.filter((a) => a.is_active && !a.months[month]).sort(byName), ...evaluated.sort(byName)];
};

// Analitos que requieren atención ----------------------------------------------

export type Severity = 'critical' | 'serious' | 'warning';

export interface AttentionReason {
  label: string;
  severity: Severity;
}

export interface AttentionItem {
  analyte: ScopeAnalyte;
  cell: OverviewCell;
  reasons: AttentionReason[];
  score: number;
}

const WEIGHT: Record<Severity, number> = { critical: 5, serious: 3, warning: 1 };
const has = (cell: OverviewCell, code: AlertCode) => cell.alert_codes.includes(code);
const sigmaText = (value: number) => value.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Motivos por los que un analito merece revisión en el mes de corte. */
export const reasonsFor = (cell: OverviewCell, previous: OverviewCell | null): AttentionReason[] => {
  const reasons: AttentionReason[] = [];
  if (cell.verdict === 'R') reasons.push({ label: 'No aceptable', severity: 'critical' });
  if (cell.sigma <= 3) reasons.push({ label: `σ ${sigmaText(cell.sigma)} inaceptable`, severity: 'critical' });
  else if (cell.sigma < 4) reasons.push({ label: `σ ${sigmaText(cell.sigma)} < 4`, severity: 'serious' });
  else if (has(cell, 'LEVEL_SIGMA_BELOW_4')) reasons.push({ label: 'Un nivel con σ < 4', severity: 'warning' });
  if (has(cell, 'LEVEL_OUT')) reasons.push({ label: 'Nivel fuera de criterio', severity: 'serious' });
  if (cell.followups.nonconformities_open > 0) reasons.push({ label: 'Incumplimiento abierto', severity: 'serious' });
  if (has(cell, 'TREND')) reasons.push({ label: 'Tendencia', severity: 'warning' });
  if (cell.verdict === 'A' && cell.te_index >= 0.8) reasons.push({ label: 'IET cerca del límite', severity: 'warning' });
  if (previous && previous.sigma - cell.sigma >= 1) {
    reasons.push({ label: `σ bajó de ${sigmaText(previous.sigma)} a ${sigmaText(cell.sigma)}`, severity: 'warning' });
  }
  return reasons;
};

/** Analitos con algún motivo de revisión, del más grave al menos grave. */
export const attentionList = (analytes: ScopeAnalyte[], months: string[], month: string | null): AttentionItem[] => {
  if (!month) return [];
  const prev = previousOf(months, month);
  return analytes
    .flatMap((analyte) => {
      const cell = analyte.months[month];
      if (!cell) return [];
      const reasons = reasonsFor(cell, prev ? (analyte.months[prev] ?? null) : null);
      const score = reasons.reduce((sum, r) => sum + WEIGHT[r.severity], 0);
      return score ? [{ analyte, cell, reasons, score }] : [];
    })
    .sort((a, b) => b.score - a.score || a.cell.sigma - b.cell.sigma);
};

// Agrupación por área ----------------------------------------------------------

export interface AreaRow {
  area_name: string;
  analytes: ScopeAnalyte[];
  summary: ScopeSummary;
  /** Estado del registro ANA-REG-053 del área en el mes de corte. */
  closure: 'NONE' | 'SIGNING' | 'CLOSED' | null;
}

export const groupByArea = (
  analytes: ScopeAnalyte[],
  months: string[],
  month: string | null,
  byMonth: DashboardMonth[],
): AreaRow[] => {
  const areas = [...new Set(analytes.map((a) => a.area_name))].sort((a, b) => a.localeCompare(b, 'es'));
  const closures = byMonth.find((m) => m.month === month)?.closures ?? [];
  return areas.map((area_name) => {
    const list = analytes.filter((a) => a.area_name === area_name);
    return {
      area_name,
      analytes: list,
      summary: summarize(list, months, month),
      closure: month ? (closures.find((c) => c.area_name === area_name)?.status ?? null) : null,
    };
  });
};

// Gráfica de decisión del método (seis sigma normalizada) ------------------------

export interface DecisionPoint {
  /** CV / ETp × 100 */
  x: number;
  /** |sesgo| / ETp × 100 */
  y: number;
}

/**
 * Coordenadas normalizadas: con ellas sigma = (100 − y) / x, así que las rectas
 * de sigma 2…6 son las mismas para cualquier analito y límite.
 */
export const decisionPoint = (cell: { cv: number; bias: number; allowable_te: number }): DecisionPoint | null =>
  cell.allowable_te > 0 && cell.cv > 0
    ? { x: (cell.cv / cell.allowable_te) * 100, y: (Math.abs(cell.bias) / cell.allowable_te) * 100 }
    : null;

/**
 * Registros ANA-REG-053 firmados / esperados en el año: un registro por área y
 * mes ya terminado con captura (como el total del servidor), opcionalmente de un área.
 */
export const recordsFor = (byMonth: DashboardMonth[], area: string | null, today = new Date()) => {
  const current = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  let closed = 0;
  let expected = 0;
  for (const m of byMonth) {
    if (!m.captured || m.month >= current) continue;
    const list = area ? m.closures.filter((c) => c.area_name === area) : m.closures;
    expected += list.length;
    closed += list.filter((c) => c.status === 'CLOSED').length;
  }
  return { closed, expected };
};
