import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { moduleGradient, moduleVisuals } from './brand/moduleVisuals';
import { useModuleSwitchStore } from '../store/useModuleSwitchStore';
import type { ModuleCode } from '../types/models';

/**
 * Aviso mientras se abre otro modulo: barra de progreso arriba con el color del
 * modulo destino y una tarjeta "Abriendo …" sobre la pantalla actual.
 */
export const ModuleSwitchOverlay = ({ moduleCode }: { moduleCode: ModuleCode }) => {
  const target = useModuleSwitchStore((state) => state.target);
  if (!target || target === moduleCode) return null;
  const visual = moduleVisuals[target];
  const Icon = visual.icon;
  return createPortal(
    <div className="fixed inset-0 z-[70]" role="status" aria-live="polite">
      <div className="absolute inset-x-0 top-0 h-1 overflow-hidden bg-white/40">
        <span className="module-switch-bar absolute inset-y-0 w-1/3 rounded-full" style={{ background: moduleGradient(visual, 90) }} />
      </div>
      <div className="module-switch-fade absolute inset-0 flex items-center justify-center bg-white/55 backdrop-blur-[3px]">
        <div className="myv-rise flex items-center gap-3 rounded-2xl bg-white px-5 py-4 shadow-2xl ring-1 ring-[rgba(15,23,42,0.06)]">
          <span
            className="relative inline-flex h-11 w-11 items-center justify-center rounded-2xl text-white"
            style={{ background: moduleGradient(visual), boxShadow: `0 10px 22px -10px ${visual.glow}` }}
            aria-hidden="true"
          >
            <Icon size={20} />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Cambiando de módulo</p>
            <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
              Abriendo {visual.name ?? visual.eyebrow}
              <Loader2 size={15} className="animate-spin" style={{ color: visual.to }} aria-hidden="true" />
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
