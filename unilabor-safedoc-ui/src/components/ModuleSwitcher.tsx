import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { MODULE_ORDER, moduleGradient, moduleVisuals } from './brand/moduleVisuals';
import { useAuthStore } from '../store/useAuthStore';
import type { ModuleCode } from '../types/models';
import { getModuleHomePath } from '../utils/modules';
import { prefetchModule } from '../utils/modulePrefetch';
import { useModuleSwitchStore } from '../store/useModuleSwitchStore';

/**
 * Accesos rapidos a los modulos de la cuenta, en el encabezado: un icono con el
 * degradado de cada modulo (mismos colores que el selector). El actual va
 * resaltado; al tocar otro se cambia de modulo sin pasar por /select-module.
 */
export const ModuleSwitcher = ({ moduleCode, compact = false }: { moduleCode: ModuleCode; compact?: boolean }) => {
  const navigate = useNavigate();
  const availableModules = useAuthStore((state) => state.availableModules);
  const setActiveModule = useAuthStore((state) => state.setActiveModule);
  const switching = useModuleSwitchStore((state) => state.target);
  const startSwitch = useModuleSwitchStore((state) => state.start);
  if (availableModules.length < 2) return null;

  const modules = [...availableModules].sort((a, b) => MODULE_ORDER.indexOf(a.code) - MODULE_ORDER.indexOf(b.code));
  const size = compact ? 'h-7 w-7' : 'h-8 w-8';

  return (
    <nav aria-label="Cambiar de módulo" className={`flex items-center ${compact ? 'gap-1' : 'gap-1.5 border-r border-[rgba(0,65,106,0.08)] pr-3'}`}>
      {modules.map((access) => {
        const visual = moduleVisuals[access.code];
        const Icon = visual.icon;
        const label = visual.name ?? access.name;
        const active = access.code === moduleCode;
        const loading = switching === access.code;
        return (
          <button
            key={access.code}
            type="button"
            title={active ? `${label} (actual)` : `Ir a ${label}`}
            aria-label={active ? `${label}, módulo actual` : `Ir a ${label}`}
            aria-current={active ? 'page' : undefined}
            onMouseEnter={() => prefetchModule(access.code)}
            onFocus={() => prefetchModule(access.code)}
            onTouchStart={() => prefetchModule(access.code)}
            disabled={Boolean(switching) && !loading}
            aria-busy={loading || undefined}
            onClick={() => {
              if (active || switching) return;
              startSwitch(access.code);
              setActiveModule(access.code);
              navigate(getModuleHomePath(access.code));
            }}
            className={`relative inline-flex ${size} shrink-0 items-center justify-center rounded-xl text-white transition duration-200 ${
              active || loading ? 'scale-110 cursor-default ring-2 ring-white' : 'opacity-75 saturate-[0.85] hover:-translate-y-0.5 hover:scale-110 hover:opacity-100 hover:saturate-100'
            }`}
            style={{
              background: moduleGradient(visual),
              boxShadow: active ? `0 6px 16px -4px ${visual.glow}, 0 0 0 4px ${visual.glow}` : `0 4px 10px -6px ${visual.glow}`,
            }}
          >
            {loading ? (
              <Loader2 size={compact ? 14 : 16} className="animate-spin" aria-hidden="true" />
            ) : (
              <Icon size={compact ? 14 : 16} aria-hidden="true" />
            )}
          </button>
        );
      })}
    </nav>
  );
};
