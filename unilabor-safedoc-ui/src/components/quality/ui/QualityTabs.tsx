import type { KeyboardEvent } from 'react';
import { SLIDING_INDICATOR_CLASS, useSlidingIndicator } from '../../../hooks/useSlidingIndicator';
import type { ExpedientTab } from '../../../utils/expedientTabs';
import { QUALITY, qualityGradient, type QualityAccent } from './qualityStyles';

interface QualityTabsProps {
  tabs: ExpedientTab[];
  active: string;
  onChange: (key: string) => void;
  ariaLabel: string;
  /** Color de otro módulo (por defecto, Calidad). */
  accent?: QualityAccent;
  /** Enlaza las pestañas con su panel (id `${idBase}-panel`) y permite recorrerlas con las flechas, Inicio y Fin. */
  idBase?: string;
}

/** Pestañas del módulo de Calidad: barra de vidrio fija con la pestaña activa en degradado teal. */
export const QualityTabs = ({ tabs, active, onChange, ariaLabel, accent = QUALITY, idBase }: QualityTabsProps) => {
  const { containerRef, indicatorRef, itemRef } = useSlidingIndicator(active);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = tabs.length - 1;
    const target = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    const next = target === undefined ? undefined : tabs[target];
    if (!idBase || !next) return;
    event.preventDefault();
    onChange(next.key);
    document.getElementById(`${idBase}-tab-${next.key}`)?.focus();
  };

  return (
  <div className="sticky top-0 z-20 -mx-1 px-1 py-1.5" role="tablist" aria-label={ariaLabel}>
    <div
      ref={containerRef}
      className="relative inline-flex max-w-full flex-wrap gap-1 rounded-2xl border border-white/80 bg-white/70 p-1 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.25)] ring-1 ring-slate-900/[0.04] backdrop-blur-xl"
    >
      <span
        ref={indicatorRef}
        className={`${SLIDING_INDICATOR_CLASS} rounded-xl`}
        style={{ background: qualityGradient(135, accent), boxShadow: `0 10px 20px -12px ${accent.glow}` }}
        aria-hidden
      />
      {tabs.map((tab, index) => {
        const selected = tab.key === active;
        return (
          <button
            key={tab.key}
            ref={itemRef(tab.key)}
            type="button"
            role="tab"
            aria-selected={selected}
            {...(idBase && {
              id: `${idBase}-tab-${tab.key}`,
              'aria-controls': selected ? `${idBase}-panel` : undefined,
              tabIndex: selected ? 0 : -1,
              onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => onKeyDown(event, index),
            })}
            onClick={() => onChange(tab.key)}
            className={`relative z-10 inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors duration-300 ${
              selected ? 'text-white' : `text-slate-600 ${accent === QUALITY ? 'hover:text-teal-800' : 'hover:text-slate-900'}`
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.badge ? (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                  selected ? 'bg-white/20 text-white' : tab.complete ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {tab.badge}
              </span>
            ) : null}
            {tab.attention ? (
              <span
                className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${tab.attention === 'critical' ? 'bg-rose-500' : 'bg-amber-400'}`}
                aria-hidden
              />
            ) : null}
          </button>
        );
      })}
    </div>
  </div>
);
};
