import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { NAV_CONFIG } from '../config/navigation';
import { useAuthStore } from '../store/useAuthStore';
import type { ModuleCode } from '../types/models';
import { hasPermission } from '../utils/permissions';
import { getModuleHomePath } from '../utils/modules';

/**
 * Pantalla de entrada del módulo (la de getModuleHomePath). Sin su permiso, manda
 * a la primera opción del menú que la persona puede ver; al menos, Mi perfil.
 */
export const ModuleHome = ({ module, children }: { module: ModuleCode; children: ReactNode }) => {
  const permissions = useAuthStore((state) => state.permissions);
  const allowed = NAV_CONFIG[module].flatMap((section) => section.items).filter((item) => !item.permission || hasPermission(permissions, item.permission));
  const home = getModuleHomePath(module);
  return allowed.some((item) => item.path === home) ? <>{children}</> : <Navigate to={allowed[0]!.path} replace />;
};
