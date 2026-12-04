import { CalendarClock } from 'lucide-react';
import type { BulkExtendScope } from '../../../types/models';
import { SelectToggle } from './SelectToggle';

interface ReadingBulkExtendBarProps {
  /** Lectores ampliables que muestra el filtro actual (todas las páginas). */
  filteredEligibleCount: number;
  /** Cuántos de esos están seleccionados. */
  filteredSelectedCount: number;
  selectedCount: number;
  expiredCount: number;
  unsignedCount: number;
  onToggleAll: () => void;
  onExtend: (scope: BulkExtendScope) => void;
  /** Ámbito para los tooltips: «de esta publicación» (por defecto) o «de este colaborador». */
  contextLabel?: string;
  /** Qué se selecciona: «lectores» (por defecto) o «lecturas». */
  unitLabel?: string;
}

const actionClass =
  'inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition duration-200 enabled:hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40';

/**
 * Barra de «Ampliar plazo» en lote del panel de una publicación abierta. Está
 * siempre montada (los botones solo se deshabilitan) para que nada salte.
 */
export const ReadingBulkExtendBar = ({
  filteredEligibleCount,
  filteredSelectedCount,
  selectedCount,
  expiredCount,
  unsignedCount,
  onToggleAll,
  onExtend,
  contextLabel = 'de esta publicación',
  unitLabel = 'lectores',
}: ReadingBulkExtendBarProps) => {
  const allChecked = filteredEligibleCount > 0 && filteredSelectedCount === filteredEligibleCount;
  const someChecked = filteredSelectedCount > 0 && !allChecked;
  const toggleTitle =
    filteredEligibleCount > 0
      ? allChecked
        ? 'Quitar la selección de los que muestra el filtro'
        : `Seleccionar los ${filteredEligibleCount} ${unitLabel} ampliables que muestra el filtro`
      : `El filtro no muestra ${unitLabel} ampliables`;

  return (
    <div className="flex flex-nowrap items-center gap-2 overflow-x-auto rounded-2xl border border-white/80 bg-slate-50/70 px-3 py-2 ring-1 ring-slate-900/[0.04] backdrop-blur">
      <span className="flex shrink-0 items-center gap-2 text-xs font-medium text-slate-700">
        <SelectToggle
          checked={allChecked}
          indeterminate={someChecked}
          disabled={filteredEligibleCount === 0}
          onChange={onToggleAll}
          title={toggleTitle}
          ariaLabel={`Seleccionar todos los ${unitLabel} ampliables del filtro`}
        />
        <span className="tabular-nums">Todos ({filteredEligibleCount})</span>
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
        <CalendarClock size={13} className="text-teal-600" /> Ampliar plazo:
      </span>
      <button
        type="button"
        disabled={selectedCount === 0}
        onClick={() => onExtend('selected')}
        title={`Ampliar el plazo a los ${unitLabel} seleccionados`}
        className={`${actionClass} shrink-0 border-teal-600 bg-teal-600 text-white shadow-sm shadow-teal-600/25 enabled:hover:bg-teal-700`}
      >
        <span className="tabular-nums">Seleccionados ({selectedCount})</span>
      </button>
      <button
        type="button"
        disabled={expiredCount === 0}
        onClick={() => onExtend('expired')}
        title={`Ampliar el plazo a todos los vencidos ${contextLabel} (sin importar el filtro)`}
        className={`${actionClass} shrink-0 border-rose-200 bg-white/80 text-rose-700 enabled:hover:border-rose-300 enabled:hover:bg-rose-50`}
      >
        <span className="tabular-nums">Vencidos ({expiredCount})</span>
      </button>
      <button
        type="button"
        disabled={unsignedCount === 0}
        onClick={() => onExtend('unsigned')}
        title={`Ampliar el plazo a todos los sin firmar ${contextLabel} (vencidos o no), sin importar el filtro`}
        className={`${actionClass} shrink-0 border-slate-200/80 bg-white/80 text-slate-700 enabled:hover:border-teal-300 enabled:hover:bg-teal-50/60 enabled:hover:text-teal-800`}
      >
        <span className="tabular-nums">Sin firmar ({unsignedCount})</span>
      </button>
    </div>
  );
};
