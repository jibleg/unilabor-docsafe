import { notFound } from '../analytical/analytical-errors';
import { listMeasuredBranches, loadAllItems, loadUnitItems, type CaptureItem } from './capture.service';
import { accumulate, type Accumulated } from './rules';
import { auditIndicators } from './shared';
import { buildSheetPdf, SGC_REG_023 } from './sheet-pdf';

/** Tablero de la unidad y ficha en PDF: solo consulta de lo capturado. */

export interface BoardItem extends CaptureItem {
  /** Acumulado del año; null si no hay nada capturado. */
  accumulated: Accumulated | null;
}

const withAccumulated = (item: CaptureItem): BoardItem => ({
  ...item,
  accumulated: accumulate(item, item.periods.flatMap((period) => (period.result ? [{ ...period.result, target: period.target }] : []))),
});

export const getBoard = async (branchId: number, year: number): Promise<BoardItem[]> =>
  (await loadUnitItems(branchId, year)).map(withAccumulated);

/** Cada indicador de cada unidad en el año, sin consolidar: Calidad pidió comparar, no sumar unidades. */
export const getComparison = async (year: number) => {
  const [branches, items] = await Promise.all([listMeasuredBranches(), loadAllItems(year)]);
  const active = new Set(branches.map((branch) => branch.id));
  return { branches, items: items.filter((item) => active.has(item.branch_id)).map(withAccumulated) };
};

/** Ficha del SGC-REG-023 de un indicador o, sin `branchIndicatorId`, de todos los de la unidad en un solo archivo. */
export const getIndicatorSheetPdf = async (userId: string, branchId: number, year: number, branchIndicatorId?: number) => {
  const [branches, items] = await Promise.all([listMeasuredBranches(), loadUnitItems(branchId, year, branchIndicatorId)]);
  const branch = branches.find((item) => item.id === branchId);
  if (!branch || !items.length) return notFound('Ese indicador no está activo en la unidad.');
  const body = await buildSheetPdf({ branch_name: branch.name, year, items: items.map(withAccumulated), generatedAt: new Date() });
  await auditIndicators(userId, 'QUALITY_INDICATOR_SHEET_VIEWED', 'quality_indicator_sheet', branchIndicatorId ?? branchId, {
    branch_id: branchId,
    year,
    indicators: items.map((item) => item.number),
  });
  const which = branchIndicatorId === undefined ? 'fichas' : `indicador ${items[0]!.number}`;
  return { body, fileName: `${SGC_REG_023.code} ${branch.name} ${which} ${year}.pdf` };
};
