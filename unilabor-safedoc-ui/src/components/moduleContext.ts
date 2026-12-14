import { createContext, useContext } from 'react';
import { useAuthStore } from '../store/useAuthStore';
import type { ModuleCode } from '../types/models';

/**
 * Modulo de la RUTA en pantalla. Lo publica ModuleGuard, asi que dentro de un
 * modulo nunca depende de `activeModule` del store (el «ultimo modulo usado»,
 * que se actualiza despues de montar y puede ir un paso atras al navegar con
 * Atras/Adelante o al cambiar de modulo).
 */
export const ModuleContext = createContext<ModuleCode | null>(null);

/** Modulo de la ruta actual; fuera de un modulo (login, selector), el ultimo usado. */
export const useCurrentModule = (): ModuleCode | null => {
  const routeModule = useContext(ModuleContext);
  const lastUsed = useAuthStore((state) => state.activeModule);
  return routeModule ?? lastUsed;
};
