import type {
  Conclusion,
  DashboardAnalyte,
  DashboardCell,
  DashboardLevel,
  Indicators,
  LevelPerformance,
} from '../../../api/service.api-analytical';
import { monthShort } from './dashboardStyles';

/** Cálculos del nivel «analito» del tablero (funciones puras, sin React). */

/** Lo que se pulsó para abrir el detalle del mes; `level` solo en las gráficas de un nivel. */
export type MonthFocus = { chart: 'sigma' | 'bias' | 'distance' } | { chart: 'sd'; level: number } | null;

/** Factor del error total (ANA-PRC-003): ET = |sesgo| + 1.65 × CV. */
const Z = 1.65;

/** Meses del detalle: del primero al último con algo registrado; los vacíos de los extremos solo estorban. */
export const detailMonths = (analyte: DashboardAnalyte, yearMonths: string[]): string[] => {
  const known = (m: string) => Boolean(analyte.months[m] || analyte.no_data_months[m]) || analyte.partial_months.includes(m);
  const first = yearMonths.findIndex(known);
  return first < 0 ? [] : yearMonths.slice(first, yearMonths.findLastIndex(known) + 1);
};

/** Por qué un mes no tiene resultado. */
export const emptyReason = (analyte: DashboardAnalyte, month: string): { title: string; detail: string } => {
  const noData = analyte.no_data_months[month];
  if (noData) return { title: `Sin datos · ${noData.reason_label}`, detail: noData.explanation };
  if (analyte.partial_months.includes(month)) {
    return { title: 'Captura incompleta', detail: 'Faltan niveles por capturar: el mes se evalúa cuando estén todos.' };
  }
  return { title: 'Sin capturar', detail: 'No hay resultados capturados de este mes.' };
};

/** Último mes evaluado antes del indicado. */
export const previousEvaluated = (analyte: DashboardAnalyte, month: string): string | null =>
  Object.keys(analyte.months).filter((m) => m < month).sort().at(-1) ?? null;

export const levelOf = (cell: DashboardCell | null | undefined, level: number): DashboardLevel | null =>
  cell?.levels.find((l) => l.level === level) ?? null;

/** DE más alta que cumple el CV permitido, en las unidades del analito (null sin CV permitido). */
export const maxSd = (cell: DashboardCell, level: DashboardLevel): number | null =>
  cell.allowable_cv ? (cell.allowable_cv * Math.abs(level.mean)) / 100 : null;

/** Lectura en una frase de la DE de un nivel en los meses graficados, contra su máximo permitido. */
export const sdReading = (analyte: DashboardAnalyte, months: string[], level: number): string => {
  const limited = months.filter((m) => analyte.months[m]?.allowable_cv && levelOf(analyte.months[m], level));
  if (!limited.length) return 'Variación de este nivel en cada mes.';
  const over = limited.filter((m) => levelOf(analyte.months[m], level)!.cv > analyte.months[m]!.allowable_cv!);
  if (!over.length) return limited.length === 1 ? 'Dentro de lo permitido en el mes evaluado.' : `Dentro de lo permitido en los ${limited.length} meses evaluados.`;
  if (over.length > 3) return `Rebasó lo permitido en ${over.length} de ${limited.length} meses.`;
  return `Rebasó lo permitido en ${new Intl.ListFormat('es-MX').format(over.map((m) => monthShort(m).toLowerCase()))}.`;
};

const conclude = (index: number | null): Conclusion | null => (index === null ? null : index > 1 ? 'R' : 'A');
const ratio = (value: number, limit: number | null) => (limit && limit > 0 ? value / limit : null);

const indicators = (cv: number, bias: number, sigma: number, cell: DashboardCell): Indicators => {
  const te = Math.abs(bias) + Z * cv;
  const cvIndex = ratio(cv, cell.allowable_cv);
  const biasIndex = ratio(Math.abs(bias), cell.allowable_bias);
  const teIndex = te / cell.allowable_te;
  return {
    cv,
    bias,
    te,
    sigma,
    esc: sigma - Z,
    cv_index: cvIndex,
    bias_index: biasIndex,
    te_index: teIndex,
    cv_conclusion: conclude(cvIndex),
    bias_conclusion: conclude(biasIndex),
    te_conclusion: conclude(teIndex)!,
  };
};

/** Indicadores del mes con la forma de la tabla de Resultados, a partir de la celda ya cargada. */
export const cellIndicators = (cell: DashboardCell): { levels: LevelPerformance[]; unified: Indicators } => ({
  levels: cell.levels.map((l) => ({ level: l.level, ...indicators(l.cv, l.bias, l.sigma, cell) })),
  unified: indicators(cell.cv, cell.bias, cell.sigma, cell),
});

/** «13s / 22s (N3 R1)» -> «13s / 22s · N3 R1», como en Resultados. */
export const cellRule = (cell: DashboardCell) => cell.westgard.replace(/ \((N\d+ R\d+)\)$/, ' · $1');

// Escala de las gráficas ---------------------------------------------------------

/** Marcas redondas (pasos de 1, 2 o 5) dentro de [min, max]. */
export const niceTicks = (min: number, max: number, count = 4): number[] => {
  const raw = (max - min) / count;
  if (!(raw > 0)) return [min];
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((s) => s * power >= raw) ?? 10) * power;
  const ticks: number[] = [];
  for (let i = Math.ceil(min / step); i * step <= max + step * 1e-9; i += 1) ticks.push(Number((i * step).toPrecision(12)));
  return ticks;
};

/** Separa etiquetas verticales que chocarían, conservando su orden. */
export const spreadLabels = (positions: number[], gap: number, max = Infinity): number[] => {
  const order = positions.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  order.forEach((item, k) => {
    if (k > 0) item.y = Math.max(item.y, order[k - 1]!.y + gap);
  });
  // Si se pasaron del borde, se recorren hacia arriba.
  for (let k = order.length - 1; k >= 0; k -= 1) {
    const limit = k === order.length - 1 ? max : order[k + 1]!.y - gap;
    order[k]!.y = Math.min(order[k]!.y, limit);
  }
  const out = [...positions];
  for (const { y, i } of order) out[i] = y;
  return out;
};

/** Dónde escribir la cifra de un punto (`y` hacia abajo) sin tapar los otros del mismo mes. */
export const labelSpot = (y: number, others: number[]): 'above' | 'below' | 'right' => {
  const free = (from: number, to: number) => others.every((o) => o < y + from || o > y + to);
  if (free(-26, -4)) return 'above';
  if (free(4, 26)) return 'below';
  return free(-9, 9) ? 'right' : 'above';
};
