/**
 * Datos del documento controlado ANA-REG-053 (encabezado del Excel en uso,
 * «CIDE Corregido», hoja de noviembre 2026). Si Calidad emite una revision
 * nueva del formato, se actualiza aqui.
 */
export const ANA_REG_053 = {
  code: 'ANA-REG-053',
  title: 'REGISTRO DE INDICADORES DE DESEMPEÑO ANALÍTICO',
  valid_from: '14/07/2026',
  revision_label: '1 (Uno)',
} as const;

export type ClosureSlot = 'ELABORATED' | 'REVIEWED' | 'APPROVED';
export const CLOSURE_SLOTS: readonly ClosureSlot[] = ['ELABORATED', 'REVIEWED', 'APPROVED'];

/** Quien firma cada casilla (un permiso propio por firma, asignable por separado a cada rol), encabezado del PDF y cargo sugerido (el del Excel). */
export const SLOT_SPEC: Record<ClosureSlot, { permission: string; heading: string; label: string; default_title: string }> = {
  ELABORATED: {
    permission: 'ANALYTICAL.CLOSURE.ELABORATE',
    heading: 'RESPONSABLE DE ELABORACIÓN',
    label: 'Elaboró',
    default_title: 'Coordinador de Procedimientos Analíticos',
  },
  REVIEWED: {
    permission: 'ANALYTICAL.CLOSURE.REVIEW',
    heading: 'REVISÓ',
    label: 'Revisó',
    default_title: 'Coordinador de Procedimientos Analíticos',
  },
  APPROVED: {
    permission: 'ANALYTICAL.CLOSURE.APPROVE',
    heading: 'APROBÓ',
    label: 'Aprobó',
    default_title: 'Director General',
  },
};
