import type { ImportRow, VacationImportPayload, VacationImportPreview } from '../../../../types/vacationImport';

/**
 * Decisiones de RH sobre las filas con observaciones del asistente de
 * importacion y lo que resulta de ellas (filas a importar, excluidas, totales).
 *
 *  - Fila con error: se corrige el archivo (y se vuelve a cargar) o se excluye.
 *  - Fila en revision (Total − Semana Santa ≠ Ene–Jun + Jul–Dic): se acepta como
 *    criterio especial con su motivo, o se excluye.
 *  - Fila ok: se importa.
 */

export type RowDecision = { action: 'accept'; reason: string } | { action: 'exclude' };
export type Decisions = Record<number, RowDecision>;

export const MIN_REASON = 5;

export const isDecided = (row: ImportRow, decision: RowDecision | undefined): boolean => {
  if (row.status === 'ok') return true;
  if (!decision) return false;
  if (decision.action === 'exclude') return true;
  return row.status === 'review' && decision.reason.trim().length >= MIN_REASON;
};

export interface ImportPlan {
  toImport: ImportRow[];
  special: ImportRow[];
  excluded: ImportRow[];
  /** Filas con error o en revision que aun no tienen decision. */
  pending: ImportRow[];
  totals: { h1: number; h2: number; canRequestH1: number; canRequestH2: number };
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

export const buildPlan = (rows: ImportRow[], decisions: Decisions): ImportPlan => {
  const toImport: ImportRow[] = [];
  const special: ImportRow[] = [];
  const excluded: ImportRow[] = [];
  const pending: ImportRow[] = [];
  for (const row of rows) {
    const decision = decisions[row.row_number];
    if (!isDecided(row, decision)) pending.push(row);
    else if (decision?.action === 'exclude') excluded.push(row);
    else {
      toImport.push(row);
      if (row.status === 'review') special.push(row);
    }
  }
  const h1 = toImport.map((row) => row.values.h1 ?? 0);
  const h2 = toImport.map((row) => row.values.h2 ?? 0);
  return {
    toImport,
    special,
    excluded,
    pending,
    totals: {
      h1: round1(h1.reduce((sum, value) => sum + value, 0)),
      h2: round1(h2.reduce((sum, value) => sum + value, 0)),
      canRequestH1: h1.filter((value) => value > 0).length,
      canRequestH2: h2.filter((value) => value > 0).length,
    },
  };
};

const exclusionReason = (row: ImportRow): string => {
  const error = row.issues.find((issue) => issue.level === 'error') ?? row.issues.find((issue) => issue.level === 'review');
  return error ? `Excluida por RH: ${error.message}` : 'Excluida por RH';
};

export const buildPayload = (preview: VacationImportPreview, plan: ImportPlan, decisions: Decisions): VacationImportPayload => ({
  year: preview.year,
  file_name: preview.file_name,
  rows: plan.toImport.map((row) => {
    const decision = decisions[row.row_number];
    return {
      employee_id: row.employee!.id,
      row_number: row.row_number,
      free_h1: row.values.h1!,
      free_h2: row.values.h2!,
      special_reason: row.status === 'review' && decision?.action === 'accept' ? decision.reason.trim() : null,
    };
  }),
  excluded: plan.excluded.map((row) => ({ row_number: row.row_number, name: row.name, email: row.email, reason: exclusionReason(row) })),
});

/** Cuantas filas tienen al menos una observacion de cada nivel. */
export const countByLevel = (rows: ImportRow[]): { error: number; review: number; warning: number; info: number } => {
  const has = (row: ImportRow, level: string) => row.issues.some((issue) => issue.level === level);
  return {
    error: rows.filter((row) => has(row, 'error')).length,
    review: rows.filter((row) => has(row, 'review')).length,
    warning: rows.filter((row) => has(row, 'warning')).length,
    info: rows.filter((row) => has(row, 'info')).length,
  };
};
