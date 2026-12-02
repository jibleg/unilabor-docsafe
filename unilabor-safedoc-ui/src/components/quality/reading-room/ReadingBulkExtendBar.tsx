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
  'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40';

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
    <div className="flex flex-nowrap items-center gap-2 overflow-x-auto rounded-xl bg-[rgba(0,65,106,0.04)] px-3 py-2">
      <span className="flex shrink-0 items-center gap-2 text-xs font-semibold text-[var(--color-brand-700)]">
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
      <span className="ml-auto flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--unilabor-neutral)]">
        <CalendarClock size={13} /> Ampliar plazo:
      </span>
      <button
        type="button"
        disabled={selectedCount === 0}
        onClick={() => onExtend('selected')}
        title={`Ampliar el plazo a los ${unitLabel} seleccionados`}
        className={`${actionClass} shrink-0 border-[var(--color-brand-700)] bg-[var(--color-brand-700)] text-white hover:opacity-90`}
      >
        <span className="tabular-nums">Seleccionados ({selectedCount})</span>
      </button>
      <button
        type="button"
        disabled={expiredCount === 0}
        onClick={() => onExtend('expired')}
        title={`Ampliar el plazo a todos los vencidos ${contextLabel} (sin importar el filtro)`}
        className={`${actionClass} shrink-0 border-rose-200 text-rose-700 hover:bg-rose-50`}
      >
        <span className="tabular-nums">Vencidos ({expiredCount})</span>
      </button>
      <button
        type="button"
        disabled={unsignedCount === 0}
        onClick={() => onExtend('unsigned')}
        title={`Ampliar el plazo a todos los sin firmar ${contextLabel} (vencidos o no), sin importar el filtro`}
        className={`${actionClass} shrink-0 border-[rgba(0,65,106,0.15)] text-[var(--color-brand-700)] hover:bg-[rgba(0,65,106,0.05)]`}
      >
        <span className="tabular-nums">Sin firmar ({unsignedCount})</span>
      </button>
    </div>
  );
};
