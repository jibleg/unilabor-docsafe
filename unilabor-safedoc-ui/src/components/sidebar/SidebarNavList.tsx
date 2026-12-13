import { NavLink } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { iconColorFor, moduleGradient, moduleVisuals } from '../brand/moduleVisuals';
import type { ModuleCode } from '../../types/models';
import type { SidebarSection } from './useSidebarNav';

interface SidebarNavListProps {
  moduleCode: ModuleCode;
  sections: SidebarSection[];
  activePath: string | null;
  /** Riel de iconos (sidebar minimizado): sin textos, con tooltip. */
  rail?: boolean;
  onToggleSection: (key: string) => void;
  onNavigate?: () => void;
  /** Riel: muestra u oculta el tooltip del item (etiqueta y posicion en pantalla). */
  onHint?: (hint: { label: string; top: number } | null) => void;
}

/** Secciones e items del menu, con el color del modulo en el item activo. */
export const SidebarNavList = ({ moduleCode, sections, activePath, rail = false, onToggleSection, onNavigate, onHint }: SidebarNavListProps) => {
  const visual = moduleVisuals[moduleCode];
  const showHint = (label: string, element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    onHint?.({ label, top: rect.top + rect.height / 2 });
  };

  return (
    <div className={rail ? 'space-y-2' : 'space-y-5'}>
      {sections.map((section, index) => (
        <div key={section.key}>
          {rail ? (
            index > 0 ? <div className="mx-auto mb-2 h-px w-6 bg-[rgba(15,23,42,0.1)]" aria-hidden="true" /> : null
          ) : section.title ? (
            <button
              type="button"
              onClick={() => onToggleSection(section.key)}
              aria-expanded={!section.collapsed}
              className="group mb-1.5 flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left transition hover:bg-slate-50"
            >
              <span className="h-3.5 w-1 shrink-0 rounded-full" style={{ background: moduleGradient(visual, 180) }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-[12px] font-bold uppercase tracking-[0.08em] text-slate-700 group-hover:text-slate-900">
                {section.title}
              </span>
              <span className="text-[10px] font-semibold text-slate-400">{section.collapsed ? section.items.length : null}</span>
              <ChevronDown
                size={14}
                className={`shrink-0 text-slate-400 transition-transform duration-200 group-hover:text-slate-700 ${section.collapsed ? '-rotate-90' : ''}`}
                aria-hidden="true"
              />
            </button>
          ) : null}
          {!section.collapsed || rail ? (
            <ul className={rail ? 'flex flex-col items-center gap-1.5' : 'space-y-0.5'}>
              {section.items.map((item) => {
                const active = item.path === activePath;
                const Icon = item.icon;
                const tint = iconColorFor(item.path);
                return (
                  <li key={item.path} className={rail ? '' : 'w-full'}>
                    <NavLink
                      to={item.path}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      aria-label={rail ? item.label : undefined}
                      title={rail ? undefined : item.label}
                      onMouseEnter={rail ? (event) => showHint(item.label, event.currentTarget) : undefined}
                      onMouseLeave={rail ? () => onHint?.(null) : undefined}
                      onFocus={rail ? (event) => showHint(item.label, event.currentTarget) : undefined}
                      onBlur={rail ? () => onHint?.(null) : undefined}
                      className={`sd-icon-hover relative flex items-center transition duration-200 ${
                        rail ? 'h-10 w-10 justify-center rounded-xl' : 'gap-2.5 rounded-xl px-2 py-1.5 text-[13px]'
                      } ${active ? 'font-semibold text-white' : 'font-normal text-slate-600 hover:translate-x-0.5 hover:bg-[var(--mod-tint-strong)] hover:text-slate-900'}`}
                      style={active ? { background: moduleGradient(visual) } : undefined}
                    >
                      {rail ? (
                        <Icon size={18} strokeWidth={active ? 2.2 : 1.9} aria-hidden="true" className="sd-icon shrink-0" style={active ? undefined : { color: tint }} />
                      ) : (
                        <span
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors duration-200 ${active ? 'bg-white/20' : ''}`}
                          style={active ? undefined : { background: `color-mix(in srgb, ${tint} 13%, transparent)`, color: tint }}
                        >
                          <Icon size={16} strokeWidth={active ? 2.2 : 1.9} aria-hidden="true" className="sd-icon" />
                        </span>
                      )}
                      {!rail ? <span className="min-w-0 flex-1 truncate">{item.label}</span> : null}
                      {item.badgeCount > 0 ? (
                        rail ? (
                          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" aria-label={`${item.badgeCount} pendientes`} />
                        ) : (
                          <span
                            className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                              active ? 'bg-white/25 text-white' : 'bg-rose-500 text-white'
                            }`}
                          >
                            {item.badgeCount}
                          </span>
                        )
                      ) : null}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ))}
    </div>
  );
};
