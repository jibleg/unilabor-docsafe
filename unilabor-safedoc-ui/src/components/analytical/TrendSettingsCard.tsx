import { TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getTrendSettings, updateTrendSettings, type TrendSettings } from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError, notifySuccess } from '../../utils/notify';
import { qCard, qLabel } from '../quality/ui/qualityStyles';
import { aGhostButton, aInput } from './ui/analyticalStyles';

/**
 * Criterio de tendencia: mismo nivel, N meses seguidos con ICV, IS o IET en o
 * arriba del umbral (IS siempre del mismo lado). Aplica a lo que se capture después.
 */
export const TrendSettingsCard = ({ canManage }: { canManage: boolean }) => {
  const [saved, setSaved] = useState<TrendSettings | null>(null);
  const [threshold, setThreshold] = useState('');
  const [months, setMonths] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = (settings: TrendSettings) => {
    setSaved(settings);
    setThreshold(settings.index_threshold.toFixed(2));
    setMonths(String(settings.consecutive_months));
  };

  useEffect(() => {
    getTrendSettings()
      .then(apply)
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudo cargar el criterio de tendencia.')));
  }, []);

  const dirty = saved !== null && (Number(threshold) !== saved.index_threshold || Number(months) !== saved.consecutive_months);

  const save = async () => {
    const next = { index_threshold: Number(threshold), consecutive_months: Number(months) };
    if (!(next.index_threshold >= 0.5 && next.index_threshold <= 1)) return notifyError('El umbral va de 0.50 a 1.00.');
    if (!Number.isInteger(next.consecutive_months) || next.consecutive_months < 2 || next.consecutive_months > 12) {
      return notifyError('Los meses van de 2 a 12.');
    }
    setBusy(true);
    try {
      apply(await updateTrendSettings(next));
      notifySuccess('Criterio de tendencia guardado.');
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar el criterio.'));
    } finally {
      setBusy(false);
    }
  };

  if (!saved) return null;
  return (
    <section className={`${qCard} space-y-3 p-5`}>
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime-50 text-lime-700">
          <TrendingUp size={18} />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Criterio de tendencia</h2>
          <p className="text-xs text-slate-500">
            Un nivel con ICV, IS o IET de {Number(threshold || saved.index_threshold).toFixed(2)} o más durante{' '}
            {months || saved.consecutive_months} meses seguidos pide una revisión (en el IS, con el sesgo siempre del mismo lado). Aplica a lo
            que se capture después.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block w-40">
          <span className={qLabel}>Umbral del índice</span>
          <input
            className={aInput}
            inputMode="decimal"
            value={threshold}
            disabled={!canManage}
            onChange={(e) => setThreshold(e.target.value.replace(',', '.'))}
          />
        </label>
        <label className="block w-40">
          <span className={qLabel}>Meses seguidos</span>
          <input className={aInput} inputMode="numeric" value={months} disabled={!canManage} onChange={(e) => setMonths(e.target.value)} />
        </label>
        {canManage && (
          <button type="button" className={aGhostButton} onClick={() => void save()} disabled={busy || !dirty}>
            Guardar
          </button>
        )}
        {saved.updated_by_name && <p className="text-xs text-slate-400">Último cambio: {saved.updated_by_name}</p>}
      </div>
    </section>
  );
};
