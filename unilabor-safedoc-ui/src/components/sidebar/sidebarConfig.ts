import type { ModuleCode } from '../../types/models';

/** Subtitulo de la marca en el sidebar y en la barra movil. */
export const MODULE_SUBTITLE: Record<ModuleCode, string> = {
  QUALITY: 'Unilabor Calidad',
  RH: 'Unilabor RH',
  HELPDESK: 'Unilabor Activos',
  ATTENDANCE: 'Unilabor Asistencias',
  ANALYTICAL: 'Unilabor Desempeño Analítico',
  PROVIDERS: 'Unilabor Acuerdos',
  ADMIN: 'Unilabor Administración',
};

export type SidebarMode = 'expanded' | 'rail';

/** Ancho de cada modo del sidebar de escritorio. */
export const SIDEBAR_WIDTH: Record<SidebarMode, string> = { expanded: 'w-64', rail: 'w-[76px]' };
export const RAIL_PX = 76;
/** Columna de modulos (ModuleRail), a la izquierda del sidebar; solo con 2+ modulos. */
export const MODULE_RAIL_PX = 52;
export const MODULE_RAIL_WIDTH = 'w-[52px]';
/** Posicion del sidebar: pegado al borde o despues de la columna de modulos. */
export const SIDEBAR_LEFT = { withModuleRail: 'left-[52px]', alone: 'left-0' };
/** Margen del contenido para cada modo: ancho del sidebar (+ columna de modulos). */
export const CONTENT_MARGIN: Record<SidebarMode, string> = { expanded: 'lg:ml-64', rail: 'lg:ml-[76px]' };
export const CONTENT_MARGIN_WITH_MODULE_RAIL: Record<SidebarMode, string> = { expanded: 'lg:ml-[308px]', rail: 'lg:ml-[128px]' };

const MODE_KEY = 'safedoc.sidebar.mode';

export const readSidebarMode = (): SidebarMode => {
  try {
    return localStorage.getItem(MODE_KEY) === 'rail' ? 'rail' : 'expanded';
  } catch {
    return 'expanded';
  }
};

export const saveSidebarMode = (mode: SidebarMode): void => {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // localStorage no disponible: el modo dura solo esta vista.
  }
};
