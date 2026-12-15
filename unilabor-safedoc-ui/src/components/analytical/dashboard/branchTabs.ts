/** Pestañas de una sede (o de un área de la sede) en el tablero. */
export type BranchTab = 'summary' | 'areas' | 'method' | 'trend' | 'matrix';

export const BRANCH_TABS: readonly BranchTab[] = ['summary', 'areas', 'method', 'trend', 'matrix'];

/** «Áreas» compara áreas entre sí: sobra con un área elegida o si la sede solo tiene una. */
export const branchTabsFor = (area: string | null, areaCount: number): BranchTab[] =>
  BRANCH_TABS.filter((tab) => tab !== 'areas' || (!area && areaCount > 1));

/** Pestaña pedida en la URL; si falta, no existe o no aplica aquí, la primera. */
export const resolveBranchTab = (param: string | null, available: BranchTab[]): BranchTab =>
  available.find((tab) => tab === param) ?? available[0]!;
