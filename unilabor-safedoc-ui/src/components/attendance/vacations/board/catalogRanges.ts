import type { CalendarMarkRow } from '../../../../types/vacations';

/** Un rango del catalogo: dias seguidos con el mismo tipo, descripcion, puestos y sucursales. */
export interface CatalogRange {
  key: string;
  from: string;
  to: string;
  marks: CalendarMarkRow[];
}

const nextDate = (date: string): string => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
};

const signature = (mark: CalendarMarkRow): string =>
  JSON.stringify([mark.kind, mark.label, mark.deductsVacation, [...(mark.positionKeys ?? [])].sort(), [...(mark.branchIds ?? [])].sort((a, b) => a - b)]);

/** Agrupa los dias del catalogo en rangos de fechas consecutivas con la misma firma, ordenados por fecha. */
export const groupCatalogRanges = (marks: CalendarMarkRow[]): CatalogRange[] => {
  const open = new Map<string, CatalogRange>();
  const ranges: CatalogRange[] = [];
  const sorted = [...marks].sort((a, b) => (a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1));
  for (const mark of sorted) {
    const sig = signature(mark);
    const current = open.get(sig);
    if (current && nextDate(current.to) === mark.date) {
      current.to = mark.date;
      current.marks.push(mark);
      continue;
    }
    const range: CatalogRange = { key: `${sig}|${mark.date}`, from: mark.date, to: mark.date, marks: [mark] };
    open.set(sig, range);
    ranges.push(range);
  }
  return ranges;
};
