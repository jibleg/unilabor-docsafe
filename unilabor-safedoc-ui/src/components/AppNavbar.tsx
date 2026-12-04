import { useCallback, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { moduleGradient, moduleVisuals } from './brand/moduleVisuals';
import { NotificationsBell } from './NotificationsBell';
import { MobileNavDrawer } from './sidebar/MobileNavDrawer';
import { MODULE_SUBTITLE } from './sidebar/sidebarConfig';
import type { ModuleCode } from '../types/models';
import { getModuleHomePath } from '../utils/modules';

/** Barra superior en movil y tablet: marca del modulo, campana y boton del menu lateral (drawer). */
export const AppNavbar = ({ moduleCode }: { moduleCode: ModuleCode }) => {
  const location = useLocation();
  const visual = moduleVisuals[moduleCode];
  const ModuleIcon = visual.icon;
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(location.pathname);
  const close = useCallback(() => setOpen(false), []);

  // Cierra el menu al cambiar de ruta, durante el render.
  if (location.pathname !== lastPath) {
    setLastPath(location.pathname);
    setOpen(false);
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[rgba(15,23,42,0.06)] bg-white/90 backdrop-blur-xl lg:hidden">
      <div className="flex h-14 items-center gap-2 px-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition active:scale-95"
          aria-label="Abrir menú"
          aria-expanded={open}
        >
          <Menu size={22} aria-hidden="true" />
        </button>
        <NavLink to={getModuleHomePath(moduleCode)} className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ background: moduleGradient(visual), boxShadow: `0 8px 16px -8px ${visual.glow}` }}
            aria-hidden="true"
          >
            <ModuleIcon size={16} />
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] font-bold leading-tight tracking-tight text-slate-900">
              Safe<span style={{ color: visual.to }}>Doc</span>
            </span>
            <span className="block truncate text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-400">{MODULE_SUBTITLE[moduleCode]}</span>
          </span>
        </NavLink>
        <NotificationsBell />
      </div>
      <MobileNavDrawer moduleCode={moduleCode} open={open} onClose={close} />
    </header>
  );
};
