/** Pestañas de la evolución de un analito, en la URL como `?view=` (`tab` es la pestaña de la sede a la que se regresa). */
export const ANALYTE_TABS = ['sigma', 'bias', 'sd', 'distance', 'table'] as const;
export type AnalyteTab = (typeof ANALYTE_TABS)[number];

/** Pestaña pedida en la URL; si falta o no existe, la primera. */
export const resolveAnalyteTab = (param: string | null): AnalyteTab => ANALYTE_TABS.find((tab) => tab === param) ?? ANALYTE_TABS[0];
