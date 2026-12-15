import type { SheetItem } from '../../../api/service.api-analytical';
import { isResolved } from '../ui/analyticalStyles';

/** Lo que cuenta cada tarjeta de Resultados; al pulsarla, la tabla muestra justo eso. */
export type ResultsFilter = 'captured' | 'accepted' | 'rejected' | 'alerts';

const MATCH: Record<ResultsFilter, (item: SheetItem) => boolean> = {
  captured: isResolved,
  accepted: (item) => item.performance?.verdict === 'A',
  rejected: (item) => item.performance?.verdict === 'R',
  alerts: (item) => (item.performance?.alerts.length ?? 0) + item.warnings.length > 0,
};

export const parseResultsFilter = (value: string | null): ResultsFilter | null =>
  value !== null && Object.hasOwn(MATCH, value) ? (value as ResultsFilter) : null;

export const filterResults = (items: SheetItem[], filter: ResultsFilter | null): SheetItem[] =>
  filter ? items.filter(MATCH[filter]) : items;
