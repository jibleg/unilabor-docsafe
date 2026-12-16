import type { ContingencyRow } from '../../../api/service.api-attendance-contingencies';
import { isReasonValid, MIN_REASON } from './punchHelpers';

export type ContingencyTimes = Record<'in' | 'break_start' | 'break_end' | 'out', string>;

export const CONTINGENCY_FIELDS: ReadonlyArray<{ key: keyof ContingencyTimes; label: string }> = [
  { key: 'in', label: 'Entrada' },
  { key: 'break_start', label: 'Inicio descanso' },
  { key: 'break_end', label: 'Fin descanso' },
  { key: 'out', label: 'Salida' },
];

export const EMPTY_TIMES: ContingencyTimes = { in: '', break_start: '', break_end: '', out: '' };

/** Solo viajan las personas con al menos una hora. */
export const toContingencyRows = (times: Record<number, ContingencyTimes>): ContingencyRow[] =>
  Object.entries(times)
    .filter(([, value]) => Object.values(value).some(Boolean))
    .map(([id, value]) => ({
      employee_id: Number(id), in: value.in || null, break_start: value.break_start || null, break_end: value.break_end || null, out: value.out || null,
    }));

export const validateContingency = (form: { branchId: string; date: string; reason: string; rows: ContingencyRow[]; file: File | null }): string | null => {
  if (!form.branchId) return 'Selecciona la sucursal.';
  if (!form.date) return 'Indica la fecha.';
  if (!isReasonValid(form.reason)) return `El motivo debe tener al menos ${MIN_REASON} caracteres.`;
  if (!form.file) return 'Adjunta la hoja firmada.';
  if (form.rows.length === 0) return 'Captura las horas de al menos una persona.';
  return null;
};
