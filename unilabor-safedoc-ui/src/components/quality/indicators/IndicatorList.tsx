import type { ReactNode } from 'react';
import { qCard } from '../ui/qualityStyles';
import { IndicatorNumber } from './IndicatorParts';

interface Props<T> {
  items: T[];
  selectedId: number;
  onSelect: (item: T) => void;
  /** Marca breve al final del renglón: semáforo o pendientes. */
  mark: (item: T) => ReactNode;
}

/** Indicadores de la unidad a la izquierda del elegido; en Captura y en el Tablero. */
export const IndicatorList = <T extends { branch_indicator_id: number; number: number; name: string }>({ items, selectedId, onSelect, mark }: Props<T>) => (
  <nav aria-label="Indicadores" className={`${qCard} max-h-[260px] overflow-y-auto lg:max-h-none`}>
    <ul className="divide-y divide-slate-100">
      {items.map((item) => {
        const active = item.branch_indicator_id === selectedId;
        return (
          <li key={item.branch_indicator_id}>
            <button
              type="button"
              aria-current={active || undefined}
              onClick={() => onSelect(item)}
              className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 ${active ? 'bg-teal-50' : 'hover:bg-slate-50'}`}
            >
              <IndicatorNumber value={item.number} active={active} />
              <span className={`min-w-0 flex-1 text-sm leading-snug ${active ? 'font-semibold text-teal-900' : 'font-medium text-slate-800'}`}>{item.name}</span>
              {mark(item)}
            </button>
          </li>
        );
      })}
    </ul>
  </nav>
);
