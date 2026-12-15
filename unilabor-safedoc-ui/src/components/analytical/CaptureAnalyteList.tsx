import { Ban, Check, Circle, CircleDashed, Lock, PencilLine, Search, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SheetItem } from '../../api/service.api-analytical';
import { matchesSearch } from '../../utils/search';
import { isCaptureOpen } from './window/windowFormat';
import { aInput, isResolved, statusOf } from './ui/analyticalStyles';
import { AreaHeading } from './ui/AreaLabel';

interface Props {
  items: SheetItem[];
  selectedId: number | null;
  /** Analitos con cambios escritos que todavía no se guardan. */
  draftIds: ReadonlySet<number>;
  onSelect: (id: number) => void;
}

/** Con listas cortas el buscador solo estorba. */
const SEARCH_FROM = 11;

const marker = (item: SheetItem, draft: boolean): { icon: LucideIcon; className: string; label: string } => {
  if (draft) return { icon: PencilLine, className: 'text-amber-600', label: 'Sin guardar' };
  const { label } = statusOf(item);
  if (item.no_data) return { icon: Ban, className: 'text-sky-700', label };
  if (item.status === 'complete') return { icon: Check, className: 'text-lime-700', label };
  if (item.locked) return { icon: Lock, className: 'text-slate-400', label: 'En firma o cerrado' };
  if (!isCaptureOpen(item)) return { icon: Lock, className: 'text-slate-400', label: 'Fuera del periodo de captura' };
  if (item.status === 'partial') return { icon: CircleDashed, className: 'text-amber-600', label };
  return { icon: Circle, className: 'text-slate-300', label };
};

/** Analitos del mes por área, con su avance: se elige uno para capturarlo. */
export const CaptureAnalyteList = ({ items, selectedId, draftIds, onSelect }: Props) => {
  const [search, setSearch] = useState('');
  const done = items.filter(isResolved).length;

  const byArea = useMemo(() => {
    const map = new Map<string, SheetItem[]>();
    for (const item of items) {
      if (matchesSearch(search, item.analyte_name, item.area_name)) {
        map.set(item.area_name, [...(map.get(item.area_name) ?? []), item]);
      }
    }
    return [...map.entries()];
  }, [items, search]);

  return (
    <nav aria-label="Analitos" className="flex max-h-72 flex-col lg:max-h-[calc(100vh-15rem)] lg:min-h-[320px]">
      <div className="space-y-3 border-b border-slate-100 p-4">
        <p className="text-sm text-slate-600">
          <span className="font-semibold tabular-nums text-slate-900">{done}</span> de {items.length} listos
        </p>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
          <div className="h-full rounded-full bg-lime-600 transition-[width] duration-300" style={{ width: `${(done / items.length) * 100}%` }} />
        </div>
        {items.length >= SEARCH_FROM && (
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className={`${aInput} py-2 pl-9`}
              placeholder="Buscar analito"
              aria-label="Buscar analito"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        )}
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-2">
        {!byArea.length && <p className="px-2 py-4 text-center text-xs text-slate-500">Ningún analito coincide.</p>}
        {byArea.map(([area, list]) => (
          <div key={area}>
            <div className="mb-1"><AreaHeading area={area} /></div>
            <ul className="space-y-0.5">
              {list.map((item) => {
                const { icon: Icon, className, label } = marker(item, draftIds.has(item.branch_analyte_id));
                const selected = item.branch_analyte_id === selectedId;
                return (
                  <li key={item.branch_analyte_id}>
                    <button
                      type="button"
                      aria-current={selected || undefined}
                      title={label}
                      onClick={() => onSelect(item.branch_analyte_id)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm transition ${
                        selected ? 'bg-lime-50 font-semibold text-lime-900' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon size={16} className={`shrink-0 ${className}`} aria-label={label} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{item.analyte_name}</span>
                        {item.asset_label && (
                          <span className="block truncate text-[11px] font-normal text-slate-500">{item.asset_label}</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
};
