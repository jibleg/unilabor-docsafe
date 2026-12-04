import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink } from 'react-router-dom';
import { LogOut, Search, X } from 'lucide-react';
import { moduleGradient, moduleVisuals } from '../brand/moduleVisuals';
import { ModuleSwitcher } from '../ModuleSwitcher';
import { useAuthStore } from '../../store/useAuthStore';
import { useUserAvatar } from '../../hooks/useUserAvatar';
import type { ModuleCode } from '../../types/models';
import { confirmAction } from '../../utils/confirm';
import { getModuleHomePath, getModuleRole } from '../../utils/modules';
import { MODULE_SUBTITLE } from './sidebarConfig';
import { SidebarNavList } from './SidebarNavList';
import { useSidebarNav } from './useSidebarNav';

interface MobileNavDrawerProps {
  moduleCode: ModuleCode;
  open: boolean;
  onClose: () => void;
}

/**
 * Menu movil: panel lateral a toda la altura (100dvh) con su propio scroll,
 * fondo que cierra, Escape y bloqueo del scroll de la pagina. Va en un portal al
 * body: dentro del header (con backdrop-blur) un `fixed` quedaria recortado.
 */
export const MobileNavDrawer = ({ moduleCode, open, onClose }: MobileNavDrawerProps) => {
  const visual = moduleVisuals[moduleCode];
  const ModuleIcon = visual.icon;
  const [query, setQuery] = useState('');
  const { sections, activePath, toggleSection } = useSidebarNav(moduleCode, query);
  const navRef = useRef<HTMLElement>(null);
  const user = useAuthStore((state) => state.user);
  const availableModules = useAuthStore((state) => state.availableModules);
  const logout = useAuthStore((state) => state.logout);
  const { avatarUrl } = useUserAvatar();
  const displayName = user?.full_name ?? user?.name ?? 'Usuario';
  const role = getModuleRole(availableModules, moduleCode) ?? user?.role ?? 'VIEWER';

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // La pagina actual queda a la vista al abrir.
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'center' });
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const handleLogout = async () => {
    if (await confirmAction('Cerrar sesión', '¿Seguro que deseas cerrar sesión?', 'Cerrar sesión')) logout();
  };

  return createPortal(
    <div className={`fixed inset-0 z-[60] lg:hidden ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
      <div
        className={`absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Menú"
        className={`absolute inset-y-0 left-0 flex h-[100dvh] w-[86vw] max-w-[320px] flex-col bg-white shadow-2xl transition-transform duration-300 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center gap-3 px-5 pb-4 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <NavLink
            to={getModuleHomePath(moduleCode)}
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white"
            style={{ background: moduleGradient(visual), boxShadow: `0 10px 22px -10px ${visual.glow}` }}
            aria-label={`Inicio de ${visual.name ?? visual.eyebrow}`}
          >
            <ModuleIcon size={20} aria-hidden="true" />
          </NavLink>
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-bold leading-tight tracking-tight text-slate-900">
              Safe<span style={{ color: visual.to }}>Doc</span>
            </p>
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{MODULE_SUBTITLE[moduleCode]}</p>
          </div>
          <button type="button" onClick={onClose} className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-50 text-slate-500" aria-label="Cerrar menú">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {availableModules.length > 1 ? (
          <div className="mx-4 mb-3 rounded-2xl bg-slate-50 px-3 py-2.5">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Módulos</p>
            <ModuleSwitcher moduleCode={moduleCode} compact />
          </div>
        ) : null}

        <label className="mx-4 mb-3 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-[rgba(15,23,42,0.05)]">
          <Search size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar…"
            aria-label="Buscar en el menú"
            className="min-w-0 flex-1 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
          />
          {query ? (
            <button type="button" onClick={() => setQuery('')} className="text-slate-400" aria-label="Limpiar búsqueda">
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </label>

        <nav ref={navRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
          {sections.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-slate-400">Sin coincidencias.</p>
          ) : (
            <SidebarNavList moduleCode={moduleCode} sections={sections} activePath={activePath} onToggleSection={toggleSection} onNavigate={onClose} />
          )}
        </nav>

        <div className="flex items-center gap-3 border-t border-slate-100 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-sm font-bold text-slate-600">
            {avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" /> : displayName.trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{displayName}</p>
            <p className="text-[10px] uppercase tracking-wide text-slate-400">{role}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
          >
            <LogOut size={17} aria-hidden="true" />
          </button>
        </div>
      </aside>
    </div>,
    document.body,
  );
};
