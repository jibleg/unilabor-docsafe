import { create } from 'zustand';
import type { ModuleCode } from '../types/models';

/**
 * Cambio de modulo en curso desde los iconos del encabezado. React Router hace
 * la navegacion en una transicion: deja la pantalla anterior hasta que el
 * modulo nuevo termina de cargar, asi que este estado alimenta el aviso de
 * carga. Lo limpia el layout del modulo destino al montarse (o un tope de
 * seguridad si algo falla).
 */
interface ModuleSwitchState {
  target: ModuleCode | null;
  start: (target: ModuleCode) => void;
  done: () => void;
}

const SAFETY_MS = 20_000;
let safetyTimer: ReturnType<typeof setTimeout> | null = null;

export const useModuleSwitchStore = create<ModuleSwitchState>((set) => ({
  target: null,
  start: (target) => {
    if (safetyTimer) clearTimeout(safetyTimer);
    safetyTimer = setTimeout(() => set({ target: null }), SAFETY_MS);
    set({ target });
  },
  done: () => {
    if (safetyTimer) clearTimeout(safetyTimer);
    safetyTimer = null;
    set({ target: null });
  },
}));
