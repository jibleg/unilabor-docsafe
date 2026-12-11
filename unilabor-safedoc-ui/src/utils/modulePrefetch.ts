import type { ModuleCode } from '../types/models';

/**
 * Precarga el codigo de la pantalla de inicio de cada modulo (mismo import que
 * las rutas lazy de App.tsx; Vite comparte el chunk). Se llama al pasar el raton
 * por el icono del modulo, para que el cambio sea casi inmediato.
 */
const HOME_CHUNK: Record<ModuleCode, () => Promise<unknown>> = {
  QUALITY: () => import('../pages/DashboardHome'),
  RH: () => import('../pages/RhDashboardPage'),
  HELPDESK: () => import('../pages/HelpdeskDashboardPage'),
  ATTENDANCE: () => import('../pages/attendance/AttendanceDashboardPage'),
  ANALYTICAL: () => import('../pages/analytical/AnalyticalResultsPage'),
  PROVIDERS: () => import('../pages/ProvidersListPage'),
  ADMIN: () => import('../pages/UsersPage'),
};

const requested = new Set<ModuleCode>();

export const prefetchModule = (code: ModuleCode): void => {
  if (requested.has(code)) return;
  requested.add(code);
  void HOME_CHUNK[code]().catch(() => requested.delete(code));
};
