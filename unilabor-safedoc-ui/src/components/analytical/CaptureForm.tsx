import { ArrowRight, ClipboardPaste, History, Lock, Save } from 'lucide-react';
import { useEffect, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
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
import { notifyError, notifySuccess, notifyWarning } from '../../utils/notify';
import { CaptureHistoryModal } from './CaptureHistoryModal';
import { AnalyticalPrimaryButton } from './ui/analyticalUi';
import { NoDataNotice } from './NoDataParts';
import { WindowNotice } from './window/WindowNotice';
import { isCaptureOpen, isWindowOpen } from './window/windowFormat';
import { aGhostButton, aIconButton, aInput, changeTotal } from './ui/analyticalStyles';
import { AreaTag } from './ui/AreaLabel';

interface Props {
  item: SheetItem;
  month: string;
  /** Solo se muestra el analito elegido; los demás siguen montados para no perder lo escrito. */
  active: boolean;
  /** Analito con el que se continúa después de este; null si no hay otro. */
  next: SheetItem | null;
  /** `continueTo`: analito que se abre al terminar de guardar. */
  onSaved: (item: SheetItem, continueTo: SheetItem | null) => void;
  onDraftChange: (id: number, draft: boolean) => void;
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
 * Enter pasa al siguiente campo (Mayús+Enter, al anterior) en el orden de la
 * rejilla; después del último queda en el botón de guardar, que se acciona con
 * otro Enter. Recorre los elementos marcados con `data-enter`.
 */
const moveOnEnter = (event: KeyboardEvent<HTMLElement>) => {
  const target = event.target as HTMLElement;
  if (event.key !== 'Enter' || event.nativeEvent.isComposing || target.dataset.enter === undefined) return;
  // Con la tecla sostenida no se avanza ni se guarda por accidente.
  if (event.repeat) return event.preventDefault();
  if (!(target instanceof HTMLInputElement)) return;
  event.preventDefault();
  const fields = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-enter]:not(:disabled)')];
  const next = fields[fields.indexOf(target) + (event.shiftKey ? -1 : 1)];
  next?.focus();
  if (next instanceof HTMLInputElement) next.select();
};

/**
 * Captura de un analito: una fila por nivel (CV, media, media del grupo, n, lote
 * y origen). Los indicadores calculados se consultan en Resultados. Acepta pegar un bloque copiado de Excel/Unity en cualquier celda
 * numérica: las columnas se reparten hacia la derecha y las filas hacia abajo.
 */
export const CaptureForm = ({ item, month, active, next, onSaved, onDraftChange, onReload }: Props) => {
  const navigate = useNavigate();
  const [form, setForm] = useState<LevelForm[]>(() => toForm(item));
  const [baseline, setBaseline] = useState<LevelForm[]>(() => toForm(item));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const changeCount = changeTotal(item);
  const dirty = !sameForm(form, baseline);
  const hasSaved = item.levels.length > 0;
  const openFollowups = item.followups.filter((followup) => followup.status === 'OPEN');

  useEffect(() => onDraftChange(item.branch_analyte_id, dirty), [onDraftChange, item.branch_analyte_id, dirty]);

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

  const submit = async (continueTo: SheetItem | null) => {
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
      const savedForm = toForm(saved);
      setForm(savedForm);
      setBaseline(savedForm);
      setReason('');
      const followups = saved.followups.filter((followup) => followup.status === 'OPEN').length;
      // Al continuar con otro analito sus avisos dejan de verse: van en la notificación.
      const notices = [
        ...(continueTo ? saved.warnings : []),
        ...(followups ? [`Tiene ${followups} seguimiento(s) por atender.`] : []),
      ];
      if (notices.length) notifyWarning(`${item.analyte_name}: guardado. ${notices.join(' ')}`);
      else notifySuccess(`${item.analyte_name}: guardado.`);
      onSaved(saved, continueTo);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar la captura.'));
    } finally {
      setSaving(false);
    }
  };

  const editable = Boolean(item.limit) && isCaptureOpen(item);

  return (
    <article
      data-capture-id={item.branch_analyte_id}
      className={`space-y-5 p-5 sm:p-6 ${active ? '' : 'hidden'}`}
      onKeyDown={moveOnEnter}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900">{item.analyte_name}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <AreaTag area={item.area_name} />
            {[item.measurement_unit, item.asset_label].filter(Boolean).join(' · ')}
          </p>
        </div>
        {hasSaved && (
          <button
            type="button"
            className={aIconButton}
            onClick={() => setShowHistory(true)}
            aria-label="Historial de captura"
            title={changeCount ? `Historial: ${changeCount} corrección(es)` : 'Historial de captura'}
          >
            <History size={17} />
          </button>
        )}
      </header>

      {!item.locked && item.window && (
        <WindowNotice item={item} status={item.window} month={month} onOpened={onReload} />
      )}

      {item.no_data ? (
        <NoDataNotice
          record={item.no_data}
          analyteName={item.analyte_name}
          month={month}
          canVoid={isCaptureOpen(item)}
          onVoided={onReload}
        />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="text-xs font-medium text-slate-500">
                <tr>
                  <th className="w-16 px-1 pb-1.5 text-left">Nivel</th>
                  <th className="px-1 pb-1.5 text-right">CV %</th>
                  <th className="px-1 pb-1.5 text-right">Media</th>
                  <th className="px-1 pb-1.5 text-right">Media del grupo</th>
                  <th className="w-24 px-1 pb-1.5 text-right">n del grupo</th>
                  <th className="pb-1.5 pl-3 pr-1 text-left">Lote</th>
                  <th className="w-56 px-1 pb-1.5 text-left">Origen de la media</th>
                </tr>
              </thead>
              <tbody>
                {form.map((row, index) => (
                  <tr key={index}>
                    <td className="px-1 py-1 text-xs font-medium text-slate-600">Nivel {index + 1}</td>
                    {(['cv', 'mean', 'group_mean'] as const).map((key) => (
                      <td key={key} className="px-1 py-1">
                        <input
                          data-enter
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
                      <input
                        data-enter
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
                        data-enter
                        className={`${aInput} px-2.5 py-1.5`}
                        value={row.lot}
                        maxLength={60}
                        disabled={!editable}
                        aria-label={`Lote nivel ${index + 1}`}
                        onChange={(e) => set(index, 'lot', e.target.value)}
                      />
                    </td>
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {item.locked ? (
            <p className="flex items-center gap-1.5 text-sm text-slate-600">
              <Lock size={15} className="shrink-0" /> El mes está en firma o cerrado. Para corregir, quien autoriza debe reabrirlo en «Cierre mensual».
            </p>
          ) : !isWindowOpen(item.window) ? null : !item.limit ? (
            <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">
              Todavía no se puede capturar: falta el límite de este mes, que se configura en «Por sucursal».
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <ClipboardPaste size={14} /> Enter pasa al siguiente campo. También puede pegar las celdas desde Excel, en este mismo orden.
              </p>
              <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                {hasSaved && dirty && (
                  <input
                    data-enter
                    className={`${aInput} max-w-xs py-2`}
                    placeholder="Motivo de la corrección (obligatorio)"
                    aria-label="Motivo de la corrección"
                    aria-required
                    value={reason}
                    maxLength={300}
                    onChange={(e) => setReason(e.target.value)}
                  />
                )}
                {next ? (
                  <>
                    <button type="button" className={aGhostButton} onClick={() => void submit(null)} disabled={saving || !dirty}>
                      <Save size={15} /> Guardar
                    </button>
                    <AnalyticalPrimaryButton data-enter onClick={() => void submit(next)} disabled={saving || !dirty}>
                      {saving ? 'Guardando…' : `Guardar y continuar con ${next.analyte_name}`} <ArrowRight size={15} className="shrink-0" />
                    </AnalyticalPrimaryButton>
                  </>
                ) : (
                  <AnalyticalPrimaryButton data-enter onClick={() => void submit(null)} disabled={saving || !dirty}>
                    <Save size={15} /> {saving ? 'Guardando…' : 'Guardar'}
                  </AnalyticalPrimaryButton>
                )}
              </div>
            </div>
          )}

          {!dirty && item.limit && item.warnings.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">
              {item.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}

          {!dirty && openFollowups.length > 0 && (
            <button
              type="button"
              className="text-sm font-medium text-amber-800 underline-offset-2 hover:underline"
              onClick={() => navigate(`/analytical/followups?id=${openFollowups[0]!.id}`)}
            >
              {openFollowups.length === 1 ? '1 seguimiento por atender' : `${openFollowups.length} seguimientos por atender`}
            </button>
          )}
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
