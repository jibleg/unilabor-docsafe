import { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { ChevronLeft, Search, X } from 'lucide-react';
import { moduleGradient, moduleVisuals } from './brand/moduleVisuals';
import { MODULE_RAIL_PX, MODULE_SUBTITLE, RAIL_PX, SIDEBAR_LEFT, SIDEBAR_WIDTH, type SidebarMode } from './sidebar/sidebarConfig';
import { SidebarNavList } from './sidebar/SidebarNavList';
import { useSidebarNav } from './sidebar/useSidebarNav';
import type { ModuleCode } from '../types/models';
import { getModuleHomePath } from '../utils/modules';

const SHORTCUT_LABEL = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';

interface AppSidebarProps {
  moduleCode: ModuleCode;
  mode: SidebarMode;
  onToggleMode: () => void;
  /** La columna de modulos esta visible a la izquierda: el sidebar se recorre. */
  withModuleRail: boolean;
}

/**
 * Sidebar de escritorio: expandido (iconos + textos + busqueda) o minimizado en
 * un riel de iconos con tooltip. El item activo y la marca llevan el color del
 * modulo (moduleVisuals).
 */
export const AppSidebar = ({ moduleCode, mode, onToggleMode, withModuleRail }: AppSidebarProps) => {
  const rail = mode === 'rail';
  const visual = moduleVisuals[moduleCode];
  const ModuleIcon = visual.icon;
  const [query, setQuery] = useState('');
  const [hint, setHint] = useState<{ label: string; top: number } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const { sections, activePath, toggleSection } = useSidebarNav(moduleCode, rail ? '' : query);
  const navRef = useRef<HTMLElement>(null);

  // La pagina actual queda a la vista en el menu (al entrar y al cambiar de modo).
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [activePath, mode]);

  const openSearch = () => {
    setHint(null);
    onToggleMode();
    // El input aparece al expandir: se enfoca en el siguiente cuadro.
    window.requestAnimationFrame(() => searchRef.current?.focus());
  };

  // Ctrl K / ⌘K: buscar en el menu desde cualquier pantalla.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      if (rail) {
        setHint(null);
        onToggleMode();
        window.requestAnimationFrame(() => searchRef.current?.focus());
      } else {
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rail, onToggleMode]);

  return (
    <aside
      className={`fixed top-0 z-40 hidden h-screen flex-col border-r border-[var(--line)] bg-white transition-[width,left] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:flex ${withModuleRail ? SIDEBAR_LEFT.withModuleRail : SIDEBAR_LEFT.alone} ${SIDEBAR_WIDTH[mode]}`}
      aria-label="Menú del módulo"
    >
      <button
        type="button"
        onClick={() => {
          setHint(null);
          onToggleMode();
        }}
        className="absolute -right-3 top-8 z-10 inline-flex h-6 w-6 items-center justify-center rounded-full border border-[rgba(15,23,42,0.08)] bg-white text-slate-500 shadow-md transition hover:scale-110 hover:text-slate-900"
        title={rail ? 'Expandir menú' : 'Minimizar menú'}
        aria-label={rail ? 'Expandir menú lateral' : 'Minimizar menú lateral'}
      >
        <ChevronLeft size={14} className={`transition-transform duration-300 ${rail ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      <div className={`flex items-center pb-4 pt-6 ${rail ? 'justify-center px-2' : 'gap-3 px-5'}`}>
        <NavLink
          to={getModuleHomePath(moduleCode)}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white transition hover:scale-105"
          style={{ background: moduleGradient(visual) }}
          title={`Inicio de ${visual.name ?? visual.eyebrow}`}
          aria-label={`Inicio de ${visual.name ?? visual.eyebrow}`}
        >
          <ModuleIcon size={20} aria-hidden="true" />
        </NavLink>
        {!rail ? (
          <div className="min-w-0">
            <p className="text-[17px] font-bold leading-tight tracking-tight text-slate-900">
              Safe<span style={{ color: visual.to }}>Doc</span>
            </p>
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{MODULE_SUBTITLE[moduleCode]}</p>
          </div>
        ) : null}
      </div>

      <div className={rail ? 'flex justify-center px-2 pb-3' : 'px-4 pb-3'}>
        {rail ? (
          <button
            type="button"
            onClick={openSearch}
            onMouseEnter={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              setHint({ label: 'Buscar en el menú', top: rect.top + rect.height / 2 });
            }}
            onMouseLeave={() => setHint(null)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-50 text-slate-500 ring-1 ring-[rgba(15,23,42,0.05)] transition hover:text-slate-900"
            aria-label="Buscar en el menú"
          >
            <Search size={17} aria-hidden="true" />
          </button>
        ) : (
          <label className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-slate-50 px-3 py-2 transition hover:border-[var(--mod)] focus-within:border-[var(--mod)] focus-within:bg-white focus-within:shadow-[0_0_0_3px_var(--mod-ring)]">
            <Search size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => event.key === 'Escape' && setQuery('')}
              placeholder="Buscar…"
              aria-label="Buscar en el menú"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-slate-700 outline-none placeholder:text-slate-400"
            />
            {!query ? (
              <kbd className="hidden shrink-0 rounded-md border border-[var(--line)] bg-white px-1.5 py-0.5 font-sans text-[10px] font-semibold text-slate-400 xl:inline">
                {SHORTCUT_LABEL}
              </kbd>
            ) : null}
            {query ? (
              <button type="button" onClick={() => setQuery('')} className="rounded-md p-0.5 text-slate-400 hover:text-slate-700" aria-label="Limpiar búsqueda">
                <X size={14} aria-hidden="true" />
              </button>
            ) : null}
          </label>
        )}
      </div>

      <nav ref={navRef} className={`min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-6 ${rail ? "px-2 [scrollbar-width:none]" : "px-3 [scrollbar-width:thin]"}`} onScroll={() => setHint(null)}>
        {sections.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-slate-400">Sin coincidencias.</p>
        ) : (
          <SidebarNavList moduleCode={moduleCode} sections={sections} activePath={activePath} rail={rail} onToggleSection={toggleSection} onHint={setHint} />
        )}
      </nav>

      {rail && hint ? (
        <span
          role="tooltip"
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg"
          style={{ left: RAIL_PX + (withModuleRail ? MODULE_RAIL_PX : 0) + 10, top: hint.top }}
        >
          <span className="absolute -left-1 top-1/2 h-2 w-2 -translate-y-1/2 rotate-45 bg-slate-900" aria-hidden="true" />
          {hint.label}
        </span>
      ) : null}
    </aside>
  );
};
