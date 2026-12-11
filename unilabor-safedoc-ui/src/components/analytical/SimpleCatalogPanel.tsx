import { Check, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import {
  createAnalyticalCatalogItem,
  updateAnalyticalCatalogItem,
  type AnalyticalCatalogItem,
  type SimpleCatalogKind,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError, notifySuccess } from '../../utils/notify';
import { qCard } from '../quality/ui/qualityStyles';
import { AnalyticalPrimaryButton, AnalyticalToggle } from './ui/analyticalUi';
import { aIconButton, aInput } from './ui/analyticalStyles';

interface Props {
  kind: SimpleCatalogKind;
  items: AnalyticalCatalogItem[];
  canManage: boolean;
  onChanged: () => void;
}

const NOUN: Record<SimpleCatalogKind, { placeholder: string; created: string }> = {
  areas: { placeholder: 'Nueva área (ej. Uroanálisis)', created: 'Área agregada.' },
  sources: { placeholder: 'Nueva fuente (ej. Ricos 2014)', created: 'Fuente agregada.' },
};

/** Lista editable en línea para áreas y fuentes de especificación (alta, renombrar, activar). */
export const SimpleCatalogPanel = ({ kind, items, canManage, onChanged }: Props) => {
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await work();
      notifySuccess(success);
      onChanged();
      return true;
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    if (newName.trim().length < 2) return;
    if (await run(() => createAnalyticalCatalogItem(kind, newName.trim()), NOUN[kind].created)) setNewName('');
  };

  const rename = async () => {
    if (!editing || editing.name.trim().length < 2) return;
    if (await run(() => updateAnalyticalCatalogItem(kind, editing.id, { name: editing.name.trim() }), 'Nombre actualizado.')) {
      setEditing(null);
    }
  };

  return (
    <div className={`${qCard} overflow-hidden`}>
      {canManage && (
        <div className="flex gap-2 border-b border-slate-100 p-4">
          <input
            className={aInput}
            value={newName}
            maxLength={80}
            placeholder={NOUN[kind].placeholder}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
          />
          <AnalyticalPrimaryButton onClick={add} disabled={busy || newName.trim().length < 2} aria-label="Agregar">
            <Plus size={16} />
          </AnalyticalPrimaryButton>
        </div>
      )}
      <ul className="divide-y divide-slate-100">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 px-4 py-2.5">
            {editing?.id === item.id ? (
              <>
                <input
                  className={`${aInput} py-1.5`}
                  value={editing.name}
                  maxLength={80}
                  autoFocus
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') rename();
                    if (e.key === 'Escape') setEditing(null);
                  }}
                />
                <button type="button" className={aIconButton} onClick={rename} disabled={busy} aria-label="Guardar">
                  <Check size={16} />
                </button>
                <button type="button" className={aIconButton} onClick={() => setEditing(null)} aria-label="Cancelar">
                  <X size={16} />
                </button>
              </>
            ) : (
              <>
                <span className={`flex-1 text-sm ${item.is_active ? 'text-slate-800' : 'text-slate-400 line-through'}`}>{item.name}</span>
                {canManage && (
                  <>
                    <button type="button" className={aIconButton} onClick={() => setEditing({ id: item.id, name: item.name })} aria-label="Renombrar" title="Renombrar">
                      <Pencil size={15} />
                    </button>
                    <AnalyticalToggle
                      checked={item.is_active}
                      disabled={busy}
                      label={item.is_active ? 'Activo' : 'Inactivo'}
                      onChange={(next) =>
                        run(() => updateAnalyticalCatalogItem(kind, item.id, { is_active: next }), next ? 'Activado.' : 'Desactivado.')
                      }
                    />
                  </>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};
