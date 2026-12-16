interface PageTabsProps<T extends string> {
  tabs: ReadonlyArray<{ id: T; label: string; badge?: number }>;
  active: T;
  onChange: (tab: T) => void;
  label: string;
}

/** Pestañas subrayadas de una página (mismo aspecto que Parámetros). */
export const PageTabs = <T extends string>({ tabs, active, onChange, label }: PageTabsProps<T>) => (
  <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-[rgba(15,23,42,0.12)]">
    {tabs.map((tab) => (
      <button
        key={tab.id}
        type="button"
        role="tab"
        aria-selected={active === tab.id}
        onClick={() => onChange(tab.id)}
        className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold transition ${
          active === tab.id
            ? 'border-[var(--color-brand-700)] text-[var(--color-brand-700)]'
            : 'border-transparent text-slate-500 hover:text-[var(--color-brand-700)]'
        }`}
      >
        {tab.label}
        {tab.badge ? <span className="rounded-full bg-amber-100 px-1.5 text-xs font-bold text-amber-800">{tab.badge}</span> : null}
      </button>
    ))}
  </div>
);
