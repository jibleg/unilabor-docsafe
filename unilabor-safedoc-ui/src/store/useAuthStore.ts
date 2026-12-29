import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ModuleAccess, ModuleCode, User } from '../types/models';

interface AuthState {
  token: string | null;
  user: User | null;
  availableModules: ModuleAccess[];
  // Permisos efectivos por accion (RBAC). Fuente de verdad para dibujar el
  // sidebar/rutas; se rellena en login y se refresca via GET /auth/me/access.
  permissions: string[];
  activeModule: ModuleCode | null;
  /** Ultimo modulo usado por cada usuario en este navegador; sobrevive al cierre de sesion. */
  lastModules: Record<string, ModuleCode>;
  setAuth: (
    token: string,
    user: User,
    availableModules?: ModuleAccess[],
    permissions?: string[],
  ) => void;
  setUser: (user: User | null) => void;
  setAvailableModules: (modules: ModuleAccess[]) => void;
  setPermissions: (permissions: string[]) => void;
  setActiveModule: (moduleCode: ModuleCode | null) => void;
  setMustChangePassword: (value: boolean) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      availableModules: [],
      permissions: [],
      activeModule: null,
      lastModules: {},
      setAuth: (token, user, availableModules = [], permissions = []) =>
        set((state) => ({
          token,
          user,
          availableModules,
          permissions,
          // Entra directo al ultimo modulo que uso, si todavia tiene acceso.
          activeModule:
            availableModules.length === 1
              ? availableModules[0].code
              : (availableModules.find((moduleAccess) => moduleAccess.code === state.lastModules[user.id])?.code ?? null),
        })),
      setUser: (user) => set({ user }),
      setAvailableModules: (availableModules) =>
        set((state) => ({
          availableModules,
          activeModule:
            availableModules.some((moduleAccess) => moduleAccess.code === state.activeModule)
              ? state.activeModule
              : availableModules.length === 1
                ? availableModules[0].code
                : null,
        })),
      setPermissions: (permissions) => set({ permissions }),
      setActiveModule: (activeModule) =>
        set((state) => ({
          activeModule,
          lastModules: activeModule && state.user ? { ...state.lastModules, [state.user.id]: activeModule } : state.lastModules,
        })),
      setMustChangePassword: (value) =>
        set((state) => ({
          user: state.user ? { ...state.user, mustChangePassword: value } : state.user,
        })),
      logout: () =>
        set({ token: null, user: null, availableModules: [], permissions: [], activeModule: null }),
    }),
    { name: 'auth-storage' }
  )
);
