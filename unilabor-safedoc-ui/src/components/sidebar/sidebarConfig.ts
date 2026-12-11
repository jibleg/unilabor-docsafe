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
/** Margen del contenido para cada modo (mismo ancho). */
export const CONTENT_MARGIN: Record<SidebarMode, string> = { expanded: 'lg:ml-64', rail: 'lg:ml-[76px]' };
export const RAIL_PX = 76;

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
