import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';
import type { ModuleCode } from '../types/models';
import { getModuleHomePath } from '../utils/modules';
import { ModuleContext } from './moduleContext';

interface ModuleGuardProps {
  moduleCode: ModuleCode;
  children: ReactNode;
}

export const ModuleGuard = ({ moduleCode, children }: ModuleGuardProps) => {
  const token = useAuthStore((state) => state.token);
  const availableModules = useAuthStore((state) => state.availableModules);

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  const hasModuleAccess = availableModules.some((moduleAccess) => moduleAccess.code === moduleCode);

  if (!hasModuleAccess) {
    if (availableModules.length === 0) {
      return (
        <Navigate
          to="/login"
          replace
          state={{ message: 'Tu cuenta no tiene módulos habilitados.' }}
        />
      );
    }

    return <Navigate to={getModuleHomePath(availableModules[0].code)} replace />;
  }

  // El modulo lo dicta la ruta. El «ultimo usado» del store lo guarda el layout
  // al montarse (efecto), nunca durante el render: escribirlo aqui hacia que el
  // modulo saliente y el entrante se lo disputaran en cada cambio de modulo.
  return <ModuleContext.Provider value={moduleCode}>{children}</ModuleContext.Provider>;
};
