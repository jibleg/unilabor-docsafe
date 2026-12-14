import { Ban } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  NO_DATA_REASON_LABELS,
  listBranchAssets,
  registerNoData,
  type AssetOption,
  type NoDataReason,
  type SheetItem,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError, notifySuccess } from '../../utils/notify';
import { QualityModal } from '../quality/ui/QualityModal';
import { qLabel } from '../quality/ui/qualityStyles';
import { AnalyticalPrimaryButton } from './ui/analyticalUi';
import { ANALYTICAL, EYEBROW, aGhostButton, aInput, monthLabel } from './ui/analyticalStyles';

interface Props {
  branchId: number;
  branchName: string;
  /** AAAA-MM */
  month: string;
  /** Analitos del mes sin niveles capturados, sin justificar y sin bloqueo. */
  candidates: SheetItem[];
  onClose: () => void;
  onSaved: () => void;
}

const REASONS = Object.keys(NO_DATA_REASON_LABELS) as NoDataReason[];

/**
 * Registra el mes sin datos de uno o varios analitos (por ejemplo, todos los de
 * un equipo que estuvo fuera de servicio), con motivo, explicación y equipo.
 */
export const NoDataModal = ({ branchId, branchName, month, candidates, onClose, onSaved }: Props) => {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [reason, setReason] = useState<NoDataReason>('EQUIPMENT_DOWN');
  const [explanation, setExplanation] = useState('');
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [assetId, setAssetId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listBranchAssets(branchId)
      .then(setAssets)
      .catch(() => setAssets([]));
  }, [branchId]);

  const byArea = useMemo(() => {
    const map = new Map<string, SheetItem[]>();
    for (const item of candidates) map.set(item.area_name, [...(map.get(item.area_name) ?? []), item]);
    return map;
  }, [candidates]);

  const toggle = (id: number) =>
    setSelected((prev) => {
      const copy = new Set(prev);
      if (copy.has(id)) copy.delete(id);
      else copy.add(id);
      return copy;
    });

  const toggleArea = (items: SheetItem[]) =>
    setSelected((prev) => {
      const copy = new Set(prev);
      const all = items.every((i) => copy.has(i.branch_analyte_id));
      items.forEach((i) => (all ? copy.delete(i.branch_analyte_id) : copy.add(i.branch_analyte_id)));
      return copy;
    });

  const submit = async () => {
    if (!selected.size) return notifyError('Elija al menos un analito.');
    if (explanation.trim().length < 10) return notifyError('Explique el motivo (al menos 10 caracteres).');
    setSaving(true);
    try {
      const { registered } = await registerNoData({
        branch_id: branchId,
        month,
        branch_analyte_ids: [...selected],
        reason,
        explanation: explanation.trim(),
        asset_id: assetId ? Number(assetId) : null,
      });
      notifySuccess(`${registered} analito(s) registrado(s) sin datos en ${monthLabel(month)}.`);
      onSaved();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo registrar el mes sin datos.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <QualityModal
      icon={Ban}
      eyebrow={EYEBROW}
      accent={ANALYTICAL}
      title="Mes sin datos"
      subtitle={`${branchName} · ${monthLabel(month)}`}
      onClose={onClose}
      busy={saving}
      widthClass="max-w-2xl"
      footer={
        <>
          <button type="button" className={aGhostButton} onClick={onClose} disabled={saving}>Cancelar</button>
          <AnalyticalPrimaryButton onClick={submit} disabled={saving || !selected.size}>
            {saving ? 'Registrando…' : `Registrar${selected.size ? ` (${selected.size})` : ''}`}
          </AnalyticalPrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Para analitos que no tuvieron resultados de control este mes por una causa ajena a la captura. Queda la explicación en el
          registro y en el ANA-REG-053; el cierre del área lo cuenta como resuelto.
        </p>
        {[...byArea.entries()].map(([area, items]) => (
          <div key={area}>
            <div className="mb-1.5 flex items-center justify-between">
              <span className={qLabel}>{area}</span>
              <button type="button" className="text-xs font-medium text-lime-700 hover:underline" onClick={() => toggleArea(items)}>
                {items.every((i) => selected.has(i.branch_analyte_id)) ? 'Quitar todos' : 'Elegir todos'}
              </button>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {items.map((item) => (
                <label
                  key={item.branch_analyte_id}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-sm transition ${
                    selected.has(item.branch_analyte_id) ? 'border-lime-500 bg-lime-50/70 text-lime-900' : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="accent-lime-600"
                    checked={selected.has(item.branch_analyte_id)}
                    onChange={() => toggle(item.branch_analyte_id)}
                  />
                  <span className="truncate">{item.analyte_name}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className={qLabel}>Motivo</span>
            <select className={aInput} value={reason} onChange={(e) => setReason(e.target.value as NoDataReason)}>
              {REASONS.map((code) => (
                <option key={code} value={code}>{NO_DATA_REASON_LABELS[code]}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className={qLabel}>Equipo (opcional)</span>
            <select className={aInput} value={assetId} onChange={(e) => setAssetId(e.target.value)}>
              <option value="">Sin equipo especificado</option>
              {assets.map((asset) => (
                <option key={asset.id} value={asset.id}>{asset.label}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="block space-y-1">
          <span className={qLabel}>Explicación</span>
          <textarea
            className={`${aInput} min-h-[96px]`}
            placeholder="Qué pasó y desde cuándo (por ejemplo: el equipo estuvo fuera de servicio por falta de una pieza para mantenimiento correctivo)"
            value={explanation}
            maxLength={1000}
            onChange={(e) => setExplanation(e.target.value)}
          />
        </label>
      </div>
    </QualityModal>
  );
};
