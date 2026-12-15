import { Search, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { moduleInfo, plural } from './rolesModel';
import { rGhostButton, rInput, rPrimaryButton } from './rolesStyles';

/** Piezas comunes de la pantalla de roles. */

export const SearchField = ({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) => (
  <div className="relative">
    <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
    <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder} className={`${rInput} !pl-9 !pr-9`} />
    {value && (
      <button type="button" onClick={() => onChange('')} aria-label="Limpiar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700">
        <X size={14} />
      </button>
    )}
  </div>
);

export const ModuleHeading = ({ code, children }: { code: string | null; children?: ReactNode }) => {
  const { icon: Icon, label, color } = moduleInfo(code);
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: color }} aria-hidden>
        <Icon size={13} />
      </span>
      <span className="truncate text-sm font-semibold" style={{ color }}>{label}</span>
      {children}
    </span>
  );
};

export const Badge = ({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'amber' }) => (
  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${tone === 'amber' ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600'}`}>{children}</span>
);

interface SaveBarProps {
  added: number;
  removed: number;
  /** A quién alcanza el cambio. */
  impact?: string;
  saveLabel: string;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
}

/** Barra fija al pie: solo aparece con cambios sin guardar. */
export const SaveBar = ({ added, removed, impact, saveLabel, saving, onSave, onDiscard }: SaveBarProps) => {
  if (!added && !removed) return null;
  return (
    <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 shadow-lg shadow-slate-900/10" role="status">
      <p className="text-sm text-slate-800">
        <span className="font-semibold">{plural(added + removed, 'cambio sin guardar', 'cambios sin guardar')}</span>
        <span className="block text-xs text-slate-600">
          {[added > 0 && `${added} por encender`, removed > 0 && `${removed} por apagar`, impact].filter(Boolean).join(' · ')}
        </span>
      </p>
      <div className="flex gap-2">
        <button type="button" className={rGhostButton} onClick={onDiscard} disabled={saving}>Descartar</button>
        <button type="button" className={rPrimaryButton} onClick={onSave} disabled={saving}>{saving ? 'Guardando…' : saveLabel}</button>
      </div>
    </div>
  );
};
