import { ListPlus, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  assignAnalytesToBranch,
  listBranchAssets,
  type Analyte,
  type AnalyticalBranch,
  type AssetOption,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError, notifySuccess } from '../../utils/notify';
import { matchesSearch } from '../../utils/search';
import { QualityModal } from '../quality/ui/QualityModal';
import { qLabel } from '../quality/ui/qualityStyles';
import { AnalyticalPrimaryButton } from './ui/analyticalUi';
import { ANALYTICAL, EYEBROW, aGhostButton, aInput } from './ui/analyticalStyles';

interface Props {
  branch: AnalyticalBranch;
  analytes: Analyte[];
  /** analyte_id ya asignados sin equipo (para no repetirlos). */
  assignedWithoutAsset: Set<number>;
  onClose: () => void;
  onSaved: () => void;
}

/** Elige analitos del catálogo para evaluarlos en la sucursal (opcionalmente en un equipo). */
export const AssignAnalytesModal = ({ branch, analytes, assignedWithoutAsset, onClose, onSaved }: Props) => {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [assetId, setAssetId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listBranchAssets(branch.id)
      .then(setAssets)
      .catch(() => setAssets([]));
  }, [branch.id]);

  const available = useMemo(
    () => analytes.filter((a) => a.is_active && (assetId || !assignedWithoutAsset.has(a.id))),
    [analytes, assetId, assignedWithoutAsset],
  );
  const visible = available.filter((a) => matchesSearch(search, a.name, a.area_name));
  const byArea = visible.reduce<Map<string, Analyte[]>>((map, analyte) => {
    map.set(analyte.area_name, [...(map.get(analyte.area_name) ?? []), analyte]);
    return map;
  }, new Map());

  const toggle = (id: number) =>
    setSelected((prev) => {
      const copy = new Set(prev);
      if (copy.has(id)) copy.delete(id);
      else copy.add(id);
      return copy;
    });

  const toggleArea = (items: Analyte[]) =>
    setSelected((prev) => {
      const copy = new Set(prev);
      const all = items.every((a) => copy.has(a.id));
      items.forEach((a) => (all ? copy.delete(a.id) : copy.add(a.id)));
      return copy;
    });

  const submit = async () => {
    const ids = [...selected].filter((id) => available.some((a) => a.id === id));
    if (!ids.length) return notifyError('Elija al menos un analito.');
    setSaving(true);
    try {
      await assignAnalytesToBranch({ branch_id: branch.id, analyte_ids: ids, asset_id: assetId ? Number(assetId) : null });
      notifySuccess(`${ids.length} analito(s) asignado(s) a ${branch.name}.`);
      onSaved();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron asignar los analitos.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <QualityModal
      icon={ListPlus}
      eyebrow={EYEBROW}
      accent={ANALYTICAL}
      title="Asignar analitos"
      subtitle={branch.name}
      onClose={onClose}
      busy={saving}
      widthClass="max-w-2xl"
      footer={
        <>
          <button type="button" className={aGhostButton} onClick={onClose} disabled={saving}>Cancelar</button>
          <AnalyticalPrimaryButton onClick={submit} disabled={saving || !selected.size}>
            {saving ? 'Asignando…' : `Asignar${selected.size ? ` (${selected.size})` : ''}`}
          </AnalyticalPrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${aInput} pl-9`} placeholder="Buscar analito" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className={aInput} value={assetId} onChange={(e) => setAssetId(e.target.value)} aria-label="Equipo">
            <option value="">Sin equipo especificado</option>
            {assets.map((asset) => (
              <option key={asset.id} value={asset.id}>{asset.label}</option>
            ))}
          </select>
        </div>
        {!byArea.size ? (
          <p className="py-6 text-center text-sm text-slate-500">
            {available.length ? 'Sin coincidencias.' : 'Todos los analitos activos ya están asignados a esta sucursal.'}
          </p>
        ) : (
          [...byArea.entries()].map(([area, items]) => (
            <div key={area}>
              <div className="mb-1.5 flex items-center justify-between">
                <span className={qLabel}>{area}</span>
                <button type="button" className="text-xs font-medium text-lime-700 hover:underline" onClick={() => toggleArea(items)}>
                  {items.every((a) => selected.has(a.id)) ? 'Quitar todos' : 'Elegir todos'}
                </button>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {items.map((analyte) => (
                  <label
                    key={analyte.id}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-sm transition ${
                      selected.has(analyte.id) ? 'border-lime-500 bg-lime-50/70 text-lime-900' : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <input type="checkbox" className="accent-lime-600" checked={selected.has(analyte.id)} onChange={() => toggle(analyte.id)} />
                    <span className="truncate">{analyte.name}</span>
                  </label>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </QualityModal>
  );
};
