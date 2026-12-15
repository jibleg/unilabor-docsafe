import { BookMarked, Layers, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { deleteAnalyticalArea, updateAnalyticalCatalogItem, type AnalyticalCatalogItem, type SimpleCatalogKind } from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { confirmAction } from '../../utils/confirm';
import { notifyError, notifySuccess } from '../../utils/notify';
import { qCard } from '../quality/ui/qualityStyles';
import { AnalyticalToggle, EmptyState } from './ui/analyticalUi';
import { aIconButton } from './ui/analyticalStyles';
import { AreaHeading } from './ui/AreaLabel';

interface Props {
  kind: SimpleCatalogKind;
  items: AnalyticalCatalogItem[];
  /** Solo áreas: analitos de cada una, activos o dados de baja. Las que no tienen se pueden eliminar. */
  analyteCount?: ReadonlyMap<number, number>;
  canManage: boolean;
  onEdit: (item: AnalyticalCatalogItem) => void;
  onChanged: () => void;
}

/** Áreas o fuentes de especificación: editar, dar de baja y, en áreas sin analitos, eliminar. */
export const CatalogPanel = ({ kind, items, analyteCount, canManage, onEdit, onChanged }: Props) => {
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<unknown>, success: string, failure: string) => {
    setBusy(true);
    try {
      await work();
      notifySuccess(success);
      onChanged();
    } catch (error) {
      notifyError(getApiErrorMessage(error, failure));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (area: AnalyticalCatalogItem) => {
    if (await confirmAction('Eliminar área', `«${area.name}» no tiene analitos. Se eliminará del catálogo y no se podrá recuperar.`, 'Eliminar')) {
      await run(() => deleteAnalyticalArea(area.id), 'Área eliminada.', 'No se pudo eliminar el área.');
    }
  };

  if (!items.length) {
    return (
      <div className={qCard}>
        {kind === 'areas' ? (
          <EmptyState icon={Layers} title="Aún no hay áreas" hint="Agregue la primera con «Nueva área»." />
        ) : (
          <EmptyState icon={BookMarked} title="Aún no hay fuentes" hint="Agregue la primera con «Nueva fuente»." />
        )}
      </div>
    );
  }

  return (
    <ul className={`${qCard} divide-y divide-slate-100 overflow-hidden`}>
      {items.map((item) => {
        const count = analyteCount?.get(item.id) ?? 0;
        return (
          <li key={item.id} className="flex items-center gap-3 px-4 py-3">
            <div className={`min-w-0 flex-1 ${item.is_active ? '' : 'opacity-50'}`}>
              {kind === 'areas' ? (
                <AreaHeading area={item.name} count={count} bare />
              ) : (
                <span className="block truncate text-sm font-medium text-slate-900">{item.name}</span>
              )}
            </div>
            {canManage && (
              <>
                <button type="button" className={aIconButton} title="Editar" aria-label={`Editar ${item.name}`} disabled={busy} onClick={() => onEdit(item)}>
                  <Pencil size={15} />
                </button>
                {analyteCount && (
                  <button
                    type="button"
                    className={`${aIconButton} enabled:hover:bg-rose-50 enabled:hover:text-rose-700`}
                    title={count ? 'Tiene analitos: no se puede eliminar, solo dar de baja' : 'Eliminar'}
                    aria-label={`Eliminar ${item.name}`}
                    disabled={busy || count > 0}
                    onClick={() => void remove(item)}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
                <AnalyticalToggle
                  checked={item.is_active}
                  disabled={busy}
                  label={item.is_active ? 'Activa' : 'Dada de baja'}
                  onChange={(next) =>
                    void run(
                      () => updateAnalyticalCatalogItem(kind, item.id, { is_active: next }),
                      `${item.name}: ${next ? 'activada' : 'dada de baja'}.`,
                      'No se pudo actualizar.',
                    )
                  }
                />
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
};
