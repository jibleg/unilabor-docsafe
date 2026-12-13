import type { DashboardCell, SigmaLabelText } from '../../../api/service.api-analytical';

/** Metricas que se pueden ver en la matriz anual. */
export type DashboardMetric = 'sigma' | 'bias' | 'te_index';

export const METRIC_OPTIONS: Array<{ value: DashboardMetric; label: string; title: string }> = [
  { value: 'sigma', label: 'Sigma', title: 'Sigma unificada (seis sigma)' },
  { value: 'bias', label: 'Sesgo %', title: 'Sesgo unificado (%) y su índice contra el permitido' },
  { value: 'te_index', label: 'IET', title: 'Índice de error total (ET / ET permitido)' },
];

export const SIGMA_CLASS: Record<SigmaLabelText, string> = {
  Excelente: 'bg-emerald-100 text-emerald-900',
  'Muy bueno': 'bg-lime-100 text-lime-900',
  Bueno: 'bg-yellow-100 text-yellow-900',
  Pobre: 'bg-orange-100 text-orange-900',
  Inaceptable: 'bg-rose-200 text-rose-900',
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
