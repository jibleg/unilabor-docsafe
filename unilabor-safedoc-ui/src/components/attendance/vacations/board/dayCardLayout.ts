import type { DayCardDay, DayCardRow, DayCardSemester } from '../../../../types/vacations';

/** Una casilla de la tarjeta de días: un día ocupado, uno disponible o fuera del cupo del colaborador. */
export type DayCell =
  | { kind: 'day'; day: DayCardDay; excess: boolean }
  | { kind: 'collective' }
  | { kind: 'available' }
  | { kind: 'outside' };

/** Casillas del semestre: cupo + colectivos + arrastre + ajuste (0 si aún no tiene derecho). */
export const capacityOf = (semester: DayCardSemester | undefined): number =>
  semester && semester.eligible ? Math.max(0, Math.ceil(semester.quota_days + semester.collective_days + semester.carried_in_days + semester.adjustment_days + semester.transfer_days)) : 0;

/** Columnas del semestre en la página: el cupo o los días ocupados más grandes (al menos 1). */
export const columnsFor = (rows: DayCardRow[], half: 1 | 2): number =>
  Math.max(1, ...rows.map((row) => {
    const semester = row.semesters.find((item) => item.half === half);
    return Math.max(capacityOf(semester), semester?.days.length ?? 0);
  }));

/**
 * Casillas de un semestre: primero los días gozados y programados (por fecha),
 * luego los que están en análisis, después los colectivos que descuentan y RH
 * aún no aplica (Semana Santa…), los disponibles (tantos como su libre) y al
 * final los que quedan fuera de su cupo. Un día ocupado más allá del cupo se
 * marca como excedente.
 */
export const cellsFor = (semester: DayCardSemester | undefined, columns: number): DayCell[] => {
  const capacity = capacityOf(semester);
  const days = semester?.days ?? [];
  const ordered = [...days.filter((day) => day.status !== 'pending'), ...days.filter((day) => day.status === 'pending')];
  const cells: DayCell[] = ordered.map((day, index) => ({ kind: 'day', day, excess: index >= capacity }));
  const free = Math.min(capacity, Math.max(0, Math.ceil(semester?.available_days ?? capacity)));
  const reserved = Math.max(0, capacity - cells.length - free);
  for (let index = 0; index < reserved; index += 1) cells.push({ kind: 'collective' });
  while (cells.length < columns) cells.push(cells.length < capacity ? { kind: 'available' } : { kind: 'outside' });
  return cells;
};
