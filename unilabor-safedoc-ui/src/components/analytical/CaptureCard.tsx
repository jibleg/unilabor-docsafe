import { ClipboardPaste, History, Lock, Save } from 'lucide-react';
import { useState, type ClipboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CAPTURE_MEAN_SOURCES,
  MEAN_SOURCE_LABELS,
  saveCapture,
  type LevelCapturePayload,
  type MeanSource,
  type SheetItem,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError, notifySuccess } from '../../utils/notify';
import { qCard } from '../quality/ui/qualityStyles';
import { FollowupChips } from './followup/FollowupParts';
import { CaptureHistoryModal } from './CaptureHistoryModal';
import { AlertList, ControlRuleLine, IndicatorsTable, VerdictBadge } from './PerformanceParts';
import { AnalyticalPrimaryButton } from './ui/analyticalUi';
import { NoDataNotice } from './NoDataParts';
import { aInput, changeTotal, historyButton, monthLabel, pct, statusOf } from './ui/analyticalStyles';

interface Props {
  item: SheetItem;
  month: string;
  onSaved: (item: SheetItem) => void;
  /** Volver a cargar la hoja (por ejemplo, al anular el «sin datos»). */
  onReload: () => void;
}

interface LevelForm {
  cv: string;
  mean: string;
  group_mean: string;
  mean_source: MeanSource;
  group_n: string;
  lot: string;
  notes: string;
}

const NUMERIC: Array<keyof LevelForm> = ['cv', 'mean', 'group_mean', 'group_n', 'lot'];

const toForm = (item: SheetItem): LevelForm[] =>
  Array.from({ length: item.level_count }, (_, index) => {
    const saved = item.levels.find((level) => level.level === index + 1);
    return {
      cv: saved ? String(saved.cv) : '',
      mean: saved ? String(saved.mean) : '',
      group_mean: saved ? String(saved.group_mean) : '',
      mean_source: saved?.mean_source ?? 'PEER_MONTH',
      group_n: saved?.group_n?.toString() ?? '',
      lot: saved?.lot ?? '',
      notes: saved?.notes ?? '',
    };
  });

const parse = (value: string): number | null => {
  const cleaned = value.trim().replace(/\s/g, '').replace(',', '.');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
};

const sameForm = (a: LevelForm[], b: LevelForm[]) => JSON.stringify(a) === JSON.stringify(b);

const cell = `${aInput} px-2.5 py-1.5 text-right tabular-nums`;

/**
 * Captura de un analito: una fila por nivel (CV, media, media del grupo, origen,
 * n y lote). Acepta pegar un bloque copiado de Excel/Unity en cualquier celda
 * numérica: las columnas se reparten hacia la derecha y las filas hacia abajo.
 */
export const CaptureCard = ({ item, month, onSaved, onReload }: Props) => {
  const navigate = useNavigate();
  const [form, setForm] = useState<LevelForm[]>(() => toForm(item));
  const [baseline, setBaseline] = useState<LevelForm[]>(() => toForm(item));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const changeCount = changeTotal(item);
  const dirty = !sameForm(form, baseline);
  const hasSaved = item.levels.length > 0;

  const set = (index: number, key: keyof LevelForm, value: string) =>
    setForm((prev) => prev.map((row, i) => (i === index ? { ...row, [key]: value } : row)));

  const onPaste = (event: ClipboardEvent<HTMLInputElement>, rowIndex: number, key: keyof LevelForm) => {
    const text = event.clipboardData.getData('text');
    if (!/[\t\n]/.test(text.trim())) return;
    event.preventDefault();
    const startCol = NUMERIC.indexOf(key);
    const lines = text.replace(/\r/g, '').split('\n').filter((line) => line.trim() !== '');
    setForm((prev) =>
      prev.map((row, i) => {
        const line = lines[i - rowIndex];
        if (i < rowIndex || line === undefined) return row;
        const next = { ...row };
        line.split('\t').forEach((value, offset) => {
          const column = NUMERIC[startCol + offset];
          if (column) next[column] = value.trim() as never;
        });
        return next;
      }),
    );
    notifySuccess('Datos pegados; revise y guarde.');
  };

  const submit = async () => {
    const levels: LevelCapturePayload[] = [];
    for (const [index, row] of form.entries()) {
      const filled = [row.cv, row.mean, row.group_mean].some((v) => v.trim());
      if (!filled) continue;
      const cv = parse(row.cv);
      const mean = parse(row.mean);
      const group = parse(row.group_mean);
      if (cv === null || cv <= 0 || mean === null || group === null || group === 0) {
        return notifyError(`Nivel ${index + 1}: capture CV, media y media del grupo con números válidos.`);
      }
      const groupN = parse(row.group_n);
      if (row.mean_source === 'PEER_MONTH' && groupN === null) {
        return notifyError(`Nivel ${index + 1}: con grupo par mensual indique el número de datos del grupo (n).`);
      }
      levels.push({
        level: index + 1,
        cv,
        mean,
        group_mean: group,
        mean_source: row.mean_source,
        group_n: groupN === null ? null : Math.round(groupN),
        lot: row.lot.trim() || null,
        notes: row.notes.trim() || null,
      });
    }
    if (!levels.length) return notifyError('Capture al menos un nivel.');
    if (hasSaved && !reason.trim()) return notifyError('Indique el motivo de la corrección; queda en el historial.');
    setSaving(true);
    try {
      const saved = await saveCapture(item.branch_analyte_id, month, levels, reason.trim() || null);
      const next = toForm(saved);
      setForm(next);
      setBaseline(next);
      setReason('');
      notifySuccess(`${item.analyte_name}: guardado.`);
      onSaved(saved);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar la captura.'));
    } finally {
      setSaving(false);
    }
  };

  const status = statusOf(item);
  const editable = Boolean(item.limit) && !item.locked;

  return (
    <article className={`${qCard} space-y-4 p-5`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">{item.analyte_name}</h3>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${status.className}`}>{status.label}</span>
            {item.performance && <VerdictBadge verdict={item.performance.verdict} />}
          </div>
          <p className="text-xs text-slate-500">
            {item.area_name}
            {item.measurement_unit ? ` · ${item.measurement_unit}` : ''}
            {item.asset_label ? ` · ${item.asset_label}` : ''}
          </p>
          {hasSaved && (
            <button
              type="button"
              className={historyButton}
              onClick={() => setShowHistory(true)}
              title="Quién capturó y cada corrección con su motivo"
            >
              <History size={13} /> {changeCount ? `${changeCount} corrección(es)` : 'Historial'}
            </button>
          )}
        </div>
        {item.limit ? (
          <p className="text-right text-xs text-slate-500">
            <span className="font-medium text-slate-700">{item.limit.source_name}</span> desde {monthLabel(item.limit.valid_from)}
            <br />
            <span className="tabular-nums">
              CV {pct(item.limit.allowable_cv)} · Sesgo {pct(item.limit.allowable_bias)} · ET {pct(item.limit.allowable_te)}
            </span>
          </p>
        ) : (
          <p className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">Sin límite vigente</p>
        )}
      </header>

      {item.no_data ? (
        <NoDataNotice
          record={item.no_data}
          analyteName={item.analyte_name}
          month={month}
          canVoid={!item.locked}
          onVoided={onReload}
        />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                <tr>
                  <th className="w-16 px-1 pb-1.5 text-left">Nivel</th>
                  <th className="px-1 pb-1.5 text-right">CV %</th>
                  <th className="px-1 pb-1.5 text-right">Media</th>
                  <th className="px-1 pb-1.5 text-right">Media grupo</th>
                  <th className="px-1 pb-1.5 text-left">Origen de la media</th>
                  <th className="w-24 px-1 pb-1.5 text-right">n grupo</th>
                  <th className="px-1 pb-1.5 text-left">Lote</th>
                </tr>
              </thead>
              <tbody>
                {form.map((row, index) => (
                  <tr key={index}>
                    <td className="px-1 py-1 text-xs font-medium text-slate-600">Nivel {index + 1}</td>
                    {(['cv', 'mean', 'group_mean'] as const).map((key) => (
                      <td key={key} className="px-1 py-1">
                        <input
                          className={cell}
                          inputMode="decimal"
                          value={row[key]}
                          disabled={!editable}
                          aria-label={`${key} nivel ${index + 1}`}
                          onChange={(e) => set(index, key, e.target.value)}
                          onPaste={(e) => onPaste(e, index, key)}
                        />
                      </td>
                    ))}
                    <td className="px-1 py-1">
                      <select
                        className={`${aInput} px-2.5 py-1.5`}
                        value={row.mean_source}
                        disabled={!editable}
                        aria-label={`Origen de la media nivel ${index + 1}`}
                        onChange={(e) => set(index, 'mean_source', e.target.value)}
                      >
                        {CAPTURE_MEAN_SOURCES.concat(row.mean_source === 'PEER_UNRECORDED' ? ['PEER_UNRECORDED'] : []).map((value) => (
                          <option key={value} value={value}>{MEAN_SOURCE_LABELS[value]}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-1 py-1">
                      <input
                        className={cell}
                        inputMode="numeric"
                        value={row.group_n}
                        disabled={!editable}
                        placeholder={row.mean_source === 'PEER_MONTH' ? 'Oblig.' : undefined}
                        aria-required={row.mean_source === 'PEER_MONTH'}
                        aria-label={`n del grupo nivel ${index + 1}`}
                        onChange={(e) => set(index, 'group_n', e.target.value)}
                        onPaste={(e) => onPaste(e, index, 'group_n')}
                      />
                    </td>
                    <td className="px-1 py-1">
                      <input
                        className={`${aInput} px-2.5 py-1.5`}
                        value={row.lot}
                        maxLength={60}
                        disabled={!editable}
                        aria-label={`Lote nivel ${index + 1}`}
                        onChange={(e) => set(index, 'lot', e.target.value)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {item.locked ? (
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Lock size={13} /> El registro de este mes está en firma o cerrado; para corregir, quien autoriza debe reabrirlo en «Cierre mensual».
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <ClipboardPaste size={13} /> Puede pegar un bloque copiado de Excel (CV, media, media grupo, n, lote).
              </p>
            )}
            {dirty && (
              <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                {hasSaved && (
                  <input
                    className={`${aInput} max-w-xs py-1.5`}
                    placeholder="Motivo de la corrección (obligatorio)"
                    aria-required
                    value={reason}
                    maxLength={300}
                    onChange={(e) => setReason(e.target.value)}
                  />
                )}
                <AnalyticalPrimaryButton onClick={submit} disabled={saving}>
                  <Save size={15} /> {saving ? 'Guardando…' : 'Guardar'}
                </AnalyticalPrimaryButton>
              </div>
            )}
          </div>

          {item.performance && !dirty && (
            <div className="space-y-2">
              <IndicatorsTable performance={item.performance} />
              <ControlRuleLine item={item} />
            </div>
          )}
          {!dirty && <AlertList item={item} />}
          {!dirty && <FollowupChips followups={item.followups} onOpen={(id) => navigate(`/analytical/followups?id=${id}`)} />}
        </>
      )}
      {showHistory && (
        <CaptureHistoryModal
          branchAnalyteId={item.branch_analyte_id}
          analyteName={item.analyte_name}
          month={month}
          onClose={() => setShowHistory(false)}
        />
      )}
    </article>
  );
};
