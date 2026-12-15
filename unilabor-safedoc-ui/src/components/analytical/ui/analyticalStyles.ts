import { ALERT_CODE_LABELS, type AlertCode, type SheetItem, type WestgardRule } from '../../../api/service.api-analytical';
import { moduleVisuals } from '../../brand/moduleVisuals';
import { qualityGradient } from '../../quality/ui/qualityStyles';

/**
 * Lenguaje visual de Desempeño analítico: las mismas piezas de vidrio que
 * Calidad, con el verde lima de su tarjeta (moduleVisuals.ANALYTICAL).
 */
export const ANALYTICAL = moduleVisuals.ANALYTICAL;
export const EYEBROW = 'Desempeño analítico';
/** Alto fijo de los modales del módulo: no crecen ni se encogen al filtrar, cargar o validar. */
export const MODAL_HEIGHT = 'h-[min(720px,88vh)]';
/** Alto fijo de los modales cortos (un motivo y confirmar). */
export const MODAL_HEIGHT_SMALL = 'h-[min(440px,88vh)]';
/** Alto fijo de los modales con un formulario breve. */
export const MODAL_HEIGHT_FORM = 'h-[min(540px,88vh)]';
export const analyticalGradient = (angle = 135) => qualityGradient(angle, ANALYTICAL);

export const aInput =
  'w-full rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-lime-600 focus:ring-4 focus:ring-lime-600/10 disabled:bg-slate-50 disabled:text-slate-500';

export const aGhostButton =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/70 px-3.5 py-2 text-sm font-medium text-slate-700 backdrop-blur transition hover:border-lime-300 hover:bg-lime-50/60 hover:text-lime-800 disabled:cursor-not-allowed disabled:opacity-50';

/** Correcciones registradas en todos los niveles del analito en el mes. */
export const changeTotal = (item: SheetItem) => item.levels.reduce((sum, level) => sum + level.change_count, 0);

/** Botón pequeño del historial de correcciones (Captura y Resultados). */
export const historyButton =
  'inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 transition hover:border-lime-300 hover:bg-lime-50 hover:text-lime-800';

export const aIconButton =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-lime-50 hover:text-lime-700 disabled:cursor-not-allowed disabled:opacity-40';

/** Porcentaje con 1–2 decimales o «—». */
export const pct = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : `${Number(value).toLocaleString('es-MX', { maximumFractionDigits: 2 })} %`;

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** 'AAAA-MM' -> 'jun 2026'. */
export const monthLabel = (month: string) => {
  const [year, m] = month.split('-');
  return `${MONTHS[Number(m) - 1] ?? m} ${year}`;
};

/** Número con hasta `digits` decimales o «—». */
export const num = (value: number | null | undefined, digits = 2) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? '—'
    : Number(value).toLocaleString('es-MX', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Mes anterior al actual en 'AAAA-MM' (lo habitual es evaluar el mes que cerró). */
export const previousMonth = () => {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

/** Mes actual en 'AAAA-MM'. */
export const thisMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

/** Estado de captura de un analito en el mes. */
export const STATUS_LABEL: Record<SheetItem['status'], { label: string; className: string }> = {
  missing: { label: 'Sin capturar', className: 'bg-slate-100 text-slate-600' },
  partial: { label: 'Incompleto', className: 'bg-amber-50 text-amber-800' },
  complete: { label: 'Capturado', className: 'bg-lime-100 text-lime-800' },
};

/** Mes registrado sin datos (justificado). */
export const NO_DATA_STATUS = { label: 'Sin datos', className: 'bg-sky-50 text-sky-800' };

/** Estado a mostrar: el mes justificado se distingue de «Sin capturar». */
export const statusOf = (item: SheetItem) => (item.no_data ? NO_DATA_STATUS : STATUS_LABEL[item.status]);

/** Capturado completo o registrado sin datos: ya no está pendiente. */
export const isResolved = (item: SheetItem) => item.status === 'complete' || item.no_data !== null;

/** «UNILABOR CENTRO» -> «Centro». */
export const shortBranch = (name: string) =>
  name
    .replace(/^unilabor\s+/i, '')
    .toLowerCase()
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase());

/** Etiqueta de la sucursal en los selectores (botones): «UNILABOR CIDE» -> «CIDE». */
export const branchButtonLabel = (name: string) => shortBranch(name).toLocaleUpperCase('es-MX');

/** «13s / 22s / R4s · N2 R1». */
export const ruleText = (rule: WestgardRule) => `${rule.rules} · N${rule.n} R${rule.r}`;

/** «N2 · Tendencia» o «Sigma < 4». */
export const alertLabel = (code: AlertCode, level: number | null) =>
  level ? `N${level} · ${ALERT_CODE_LABELS[code]}` : ALERT_CODE_LABELS[code];
