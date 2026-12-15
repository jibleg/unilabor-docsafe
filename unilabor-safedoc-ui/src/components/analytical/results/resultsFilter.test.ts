import { describe, expect, it } from 'vitest';
import type { SheetItem } from '../../../api/service.api-analytical';
import { filterResults, parseResultsFilter } from './resultsFilter';

const item = (id: number, patch: object) =>
  ({ branch_analyte_id: id, status: 'complete', no_data: null, performance: null, warnings: [], ...patch }) as unknown as SheetItem;

const items = [
  item(1, { performance: { verdict: 'A', alerts: [] } }),
  item(2, { performance: { verdict: 'R', alerts: [{}] } }),
  item(3, { status: 'missing' }),
  item(4, { status: 'missing', no_data: { id: 1 } }),
  item(5, { status: 'partial', performance: { verdict: 'A', alerts: [] }, warnings: ['Faltan niveles'] }),
];
const ids = (filter: Parameters<typeof filterResults>[1]) => filterResults(items, filter).map((i) => i.branch_analyte_id);

describe('filtro de las tarjetas de Resultados', () => {
  it('cada tarjeta muestra lo que cuenta', () => {
    expect(ids(null)).toEqual([1, 2, 3, 4, 5]);
    expect(ids('captured')).toEqual([1, 2, 4]);
    expect(ids('accepted')).toEqual([1, 5]);
    expect(ids('rejected')).toEqual([2]);
    expect(ids('alerts')).toEqual([2, 5]);
  });

  it('ignora valores desconocidos de la URL', () => {
    expect(parseResultsFilter('rejected')).toBe('rejected');
    expect(parseResultsFilter('otro')).toBeNull();
    expect(parseResultsFilter('toString')).toBeNull();
    expect(parseResultsFilter(null)).toBeNull();
  });
});
