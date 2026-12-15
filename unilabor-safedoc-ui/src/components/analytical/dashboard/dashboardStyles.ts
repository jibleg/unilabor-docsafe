import type { DashboardCell, DashboardLevel, SigmaLabelText } from '../../../api/service.api-analytical';

/** Metricas que se pueden ver en la matriz anual. */
export type DashboardMetric = 'sigma' | 'bias' | 'te_index';

export const METRIC_OPTIONS: Array<{ value: DashboardMetric; label: string; title: string }> = [
  { value: 'sigma', label: 'Sigma', title: 'Sigma unificada (seis sigma)' },
  { value: 'bias', label: 'Sesgo %', title: 'Sesgo unificado (%) y su índice contra el permitido' },
  { value: 'te_index', label: 'IET', title: 'Índice de error total (ET / ET permitido)' },
];

/** Cómo se lee la matriz anual con cada indicador. */
export const METRIC_HELP: Record<DashboardMetric, string> = {
  sigma: 'Cada celda es la sigma unificada del mes: qué tan confiable es el método. Más alta es mejor; azul es muy bueno o excelente, naranja y rojo piden atención.',
  bias: 'Cada celda es el sesgo unificado del mes: cuánto se aleja el laboratorio de la media del grupo. El color lo compara con el permitido: verde, holgado; ámbar, cerca del límite; rojo, lo rebasa.',
  te_index: 'Cada celda es el error total del mes dividido entre el permitido. Hasta 1 cumple; ámbar está cerca del límite y rojo lo rebasa.',
};

/** Tintes de la misma escala divergente de las gráficas (azul = sigma alta, gris = 4–5, rojo = baja). */
const SIGMA_CLASS: Record<SigmaLabelText, string> = {
  Excelente: 'bg-[#cfe0f7] text-[#0e3d7e]',
  'Muy bueno': 'bg-[#e6f0fc] text-[#1757ac]',
  Bueno: 'bg-slate-100 text-slate-800',
  Pobre: 'bg-orange-100 text-orange-900',
  Inaceptable: 'bg-red-200 text-red-950',
};

/** Indice contra el permitido: verde hasta 0.80, ambar hasta 1.00 (zona de tendencia), rojo arriba. */
const indexClass = (index: number | null) =>
  index === null ? 'bg-slate-50 text-slate-700' : index > 1 ? 'bg-rose-200 text-rose-900' : index >= 0.8 ? 'bg-amber-100 text-amber-900' : 'bg-lime-50 text-lime-900';

const fixed = (value: number) => value.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const metricValue = (cell: DashboardCell, metric: DashboardMetric) =>
  metric === 'sigma' ? fixed(cell.sigma) : metric === 'bias' ? fixed(cell.bias) : fixed(cell.te_index);

export const metricClass = (cell: DashboardCell, metric: DashboardMetric) =>
  metric === 'sigma' ? SIGMA_CLASS[cell.sigma_label] : metric === 'bias' ? indexClass(cell.bias_index) : indexClass(cell.te_index);

export const METRIC_LEGEND: Record<DashboardMetric, Array<{ label: string; className: string }>> = {
  sigma: (Object.keys(SIGMA_CLASS) as SigmaLabelText[]).map((label) => ({ label, className: SIGMA_CLASS[label] })),
  bias: [
    { label: 'Índice < 0.80', className: 'bg-lime-50 text-lime-900' },
    { label: '0.80 – 1.00', className: 'bg-amber-100 text-amber-900' },
    { label: '> 1.00', className: 'bg-rose-200 text-rose-900' },
  ],
  te_index: [
    { label: 'IET < 0.80', className: 'bg-lime-50 text-lime-900' },
    { label: '0.80 – 1.00', className: 'bg-amber-100 text-amber-900' },
    { label: '> 1.00', className: 'bg-rose-200 text-rose-900' },
  ],
};

export const MONTH_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
export const monthShort = (month: string) => MONTH_SHORT[Number(month.slice(5, 7)) - 1] ?? month;
export { fixed };

/** Valor en las unidades del analito: más decimales cuanto más chico. */
export const unitNum = (value: number) => {
  const digits = Math.abs(value) >= 100 ? 1 : Math.abs(value) >= 10 ? 2 : 3;
  return value.toLocaleString('es-MX', { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

/**
 * Primeros tres colores de la paleta categórica validada (separables también con
 * daltonismo): nivel 1, 2 y 3 en todas las gráficas por nivel del analito.
 */
export const LEVEL_COLORS = ['#257de0', '#f47230', '#00b894'];

/** Diferencia de la media del laboratorio contra la del grupo, en DE del laboratorio. */
export const sdIndex = (level: Pick<DashboardLevel, 'mean' | 'group_mean' | 'sd'>): number | null =>
  level.sd > 0 ? (level.mean - level.group_mean) / level.sd : null;

/** Distancia a la media del grupo: hasta 2 DE es lo esperado, de 2 a 3 se vigila y más de 3 está lejos. */
export const distanceClass = (z: number | null) =>
  z !== null && Math.abs(z) > 3 ? 'font-semibold text-red-700' : z !== null && Math.abs(z) > 2 ? 'font-semibold text-amber-700' : '';
