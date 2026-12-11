import { Cpu, FlaskConical } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  listBranchAssets,
  updateBranchAnalyte,
  type AnalyticalCatalogItem,
  type AssetOption,
  type BranchAnalyte,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { confirmAction } from '../../utils/confirm';
import { notifyError, notifySuccess } from '../../utils/notify';
import { QualityDrawer } from '../quality/ui/QualityDrawer';
import { AnalystsSection } from './AnalystsSection';
import { LimitsSection } from './LimitsSection';
import { AnalyticalToggle } from './ui/analyticalUi';
import { ANALYTICAL, EYEBROW, aGhostButton, aInput } from './ui/analyticalStyles';

interface Props {
  branchAnalyte: BranchAnalyte | null;
  sources: AnalyticalCatalogItem[];
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}

/** Detalle de un analito en una sucursal: equipo, límites y químicos. */
export const BranchAnalyteDrawer = ({ branchAnalyte: selected, sources, canManage, onClose, onChanged }: Props) => {
  // Conserva el último analito mientras el panel se desliza al cerrar.
  const [last, setLast] = useState<BranchAnalyte | null>(selected);
  if (selected && selected !== last) setLast(selected);
  const branchAnalyte = selected ?? last;
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [assetId, setAssetId] = useState('');
  const [shownId, setShownId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  // Al abrir otro analito se toma su equipo actual (sin efecto).
  if (branchAnalyte && branchAnalyte.id !== shownId) {
    setShownId(branchAnalyte.id);
    setAssetId(branchAnalyte.asset_id ? String(branchAnalyte.asset_id) : '');
  }

  const branchId = branchAnalyte?.branch_id;
  useEffect(() => {
    if (!canManage || !branchId) return;
    listBranchAssets(branchId)
      .then(setAssets)
      .catch(() => setAssets([]));
  }, [canManage, branchId]);

  const run = async (work: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await work();
      notifySuccess(success);
      onChanged();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar.'));
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (next: boolean) => {
    if (!branchAnalyte) return;
    if (!next) {
      const ok = await confirmAction(
        'Quitar analito de la sucursal',
        `${branchAnalyte.analyte_name} dejará de evaluarse en ${branchAnalyte.branch_name}. Sus límites y químicos se conservan por si se reactiva.`,
        'Quitar',
      );
      if (!ok) return;
    }
    await run(() => updateBranchAnalyte(branchAnalyte.id, { is_active: next }), next ? 'Analito reactivado.' : 'Analito quitado de la sucursal.');
  };

  const assetChanged = branchAnalyte && (branchAnalyte.asset_id ? String(branchAnalyte.asset_id) : '') !== assetId;

  return (
    <QualityDrawer
      open={selected !== null}
      icon={FlaskConical}
      eyebrow={EYEBROW}
      accent={ANALYTICAL}
      title={branchAnalyte?.analyte_name ?? ''}
      subtitle={branchAnalyte ? `${branchAnalyte.branch_name} · ${branchAnalyte.area_name} · ${branchAnalyte.level_count} niveles` : undefined}
      onClose={onClose}
      busy={busy}
      widthClass="max-w-2xl"
      footer={
        <button type="button" className={aGhostButton} onClick={onClose} disabled={busy}>
          Cerrar
        </button>
      }
    >
      {branchAnalyte && (
        <div className="space-y-7">
          <section className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Cpu size={16} className="text-lime-700" /> Equipo
            </h3>
            {canManage ? (
              <div className="flex gap-2">
                <select className={aInput} value={assetId} onChange={(e) => setAssetId(e.target.value)} aria-label="Equipo">
                  <option value="">Sin equipo especificado</option>
                  {assets.map((asset) => (
                    <option key={asset.id} value={asset.id}>{asset.label}</option>
                  ))}
                </select>
                {assetChanged && (
                  <button
                    type="button"
                    className={aGhostButton}
                    disabled={busy}
                    onClick={() =>
                      run(() => updateBranchAnalyte(branchAnalyte.id, { asset_id: assetId ? Number(assetId) : null }), 'Equipo actualizado.')
                    }
                  >
                    Guardar
                  </button>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-700">{branchAnalyte.asset_label ?? 'Sin equipo especificado'}</p>
            )}
          </section>

          <LimitsSection branchAnalyteId={branchAnalyte.id} sources={sources} canManage={canManage} onChanged={onChanged} />

          <AnalystsSection key={branchAnalyte.id} branchAnalyte={branchAnalyte} canManage={canManage} onChanged={onChanged} />

          {canManage && (
            <section className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50/60 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-slate-800">{branchAnalyte.is_active ? 'Se evalúa en esta sucursal' : 'Quitado de esta sucursal'}</p>
                <p className="text-xs text-slate-500">Quitarlo no borra su historia.</p>
              </div>
              <AnalyticalToggle checked={branchAnalyte.is_active} disabled={busy} label="Activo en la sucursal" onChange={toggleActive} />
            </section>
          )}
        </div>
      )}
    </QualityDrawer>
  );
};
