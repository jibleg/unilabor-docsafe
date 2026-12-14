import { moduleGradient, moduleVisuals } from '../brand/moduleVisuals';
import { ModuleSwitcher } from '../ModuleSwitcher';
import type { ModuleCode } from '../../types/models';
import { MODULE_RAIL_WIDTH } from './sidebarConfig';

interface ModuleRailProps {
  moduleCode: ModuleCode;
  open: boolean;
  /** Cursor o foco encima: se muestra y no se oculta. */
  onHold: () => void;
  /** Al salir: vuelve a contar para ocultarse. */
  onRelease: () => void;
}

/**
 * Columna fija de escritorio, a la izquierda del sidebar: un icono por modulo
 * de la cuenta para cambiar de modulo. Solo se monta con 2 o mas modulos. Se
 * oculta sola (useAutoHide en MainLayout) y deja una franja con el color del
 * modulo en el borde; al acercar el cursor o tocarla, vuelve a deslizarse. Va
 * sobre el sidebar (z) para que el tooltip de cada icono no quede tapado. El
 * fondo es oscuro y toma el color del modulo actual (--mod).
 */
/** Azul marino de la tinta de SafeDoc, con un velo del color del modulo actual hacia abajo. */
const RAIL_BACKGROUND = 'linear-gradient(180deg, #0f172a 0%, #0f172a 45%, color-mix(in srgb, var(--mod) 38%, #0f172a) 100%)';

export const ModuleRail = ({ moduleCode, open, onHold, onRelease }: ModuleRailProps) => (
  <aside
    className={`fixed left-0 top-0 z-[41] hidden h-screen lg:block ${open ? MODULE_RAIL_WIDTH : 'w-2'}`}
    aria-label="Módulos"
    onMouseEnter={onHold}
    onMouseLeave={onRelease}
    onTouchStart={() => {
      // Sin cursor no hay «salir»: se muestra y vuelve a contar.
      onHold();
      onRelease();
    }}
  >
    <span
      className={`absolute inset-y-0 left-0 w-1 transition-opacity duration-500 ${open ? 'opacity-0' : 'opacity-100'}`}
      style={{ background: moduleGradient(moduleVisuals[moduleCode]) }}
      aria-hidden="true"
    />
    <div
      className={`absolute inset-y-0 left-0 flex flex-col items-center justify-center transition-[transform,opacity,visibility] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${MODULE_RAIL_WIDTH} ${
        open ? 'visible translate-x-0 opacity-100' : 'invisible -translate-x-full opacity-0'
      }`}
      style={{ background: RAIL_BACKGROUND }}
    >
      <span className="absolute inset-y-0 right-0 w-0.5 bg-[var(--mod)]" aria-hidden="true" />
      <ModuleSwitcher moduleCode={moduleCode} vertical />
    </div>
  </aside>
);
