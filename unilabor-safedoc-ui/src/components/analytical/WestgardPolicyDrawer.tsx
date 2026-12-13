import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  createWestgardPolicy,
  updateWestgardPolicy,
  type WestgardPolicy,
  type WestgardTier,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError, notifySuccess } from '../../utils/notify';
import { QualityDrawer } from '../quality/ui/QualityDrawer';
import { qLabel } from '../quality/ui/qualityStyles';
import { AnalyticalPrimaryButton } from './ui/analyticalUi';
import { ANALYTICAL, EYEBROW, aGhostButton, aIconButton, aInput, monthLabel, thisMonth } from './ui/analyticalStyles';
import { MonthField } from '../MonthField';

interface Props {
  open: boolean;
  /** Con `editing` solo se corrigen los datos del documento; si no, nueva versión basada en `base`. */
  editing: WestgardPolicy | null;
  base: WestgardPolicy | null;
  onClose: () => void;
  onSaved: () => void;
}

interface TierRow {
  key: number;
  min_sigma: string;
  rules: string;
  n: string;
  r: string;
}

interface FormState {
  document_code: string;
  document_version: string;
  valid_from: string;
  notes: string;
  tiers: Record<2 | 3, TierRow[]>;
}

let rowKey = 0;
const toRow = (tier: Partial<WestgardTier>): TierRow => ({
  key: ++rowKey,
  min_sigma: tier.min_sigma === null || tier.min_sigma === undefined ? '' : String(tier.min_sigma),
  rules: tier.rules ?? '',
  n: String(tier.n ?? 2),
  r: String(tier.r ?? 1),
});

/** Umbrales de mayor a menor; el renglón «menor a todos» (sin sigma) va al final. */
const rowsFor = (policy: WestgardPolicy | null, levelCount: 2 | 3): TierRow[] => {
  const tiers = policy?.tiers.filter((tier) => tier.level_count === levelCount) ?? [];
  const thresholds = tiers.filter((tier) => tier.min_sigma !== null).map(toRow);
  const floor = tiers.find((tier) => tier.min_sigma === null);
  return [...thresholds, { ...toRow(floor ?? { rules: '', n: levelCount, r: 1 }), min_sigma: '' }];
};

const toForm = (editing: WestgardPolicy | null, base: WestgardPolicy | null): FormState => {
  const source = editing ?? base;
  return {
    document_code: source?.document_code ?? 'ANA-PRC-003',
    document_version: editing?.document_version ?? '',
    valid_from: editing?.valid_from ?? thisMonth(),
    notes: editing?.notes ?? '',
    tiers: { 2: rowsFor(source, 2), 3: rowsFor(source, 3) },
  };
};

const parseTiers = (rows: TierRow[], levelCount: 2 | 3): WestgardTier[] | string => {
  const tiers: WestgardTier[] = [];
  for (const [index, row] of rows.entries()) {
    const isFloor = index === rows.length - 1;
    const minSigma = isFloor ? null : Number(row.min_sigma);
    if (!isFloor && (row.min_sigma.trim() === '' || !Number.isFinite(minSigma) || (minSigma as number) < 0)) {
      return `Con ${levelCount} niveles falta una sigma mínima válida.`;
    }
    const n = Number(row.n);
    const r = Number(row.r);
    if (row.rules.trim().length < 2) return `Con ${levelCount} niveles falta escribir reglas.`;
    if (!Number.isInteger(n) || n < 1 || !Number.isInteger(r) || r < 1) return `Con ${levelCount} niveles N y R deben ser enteros ≥ 1.`;
    tiers.push({ level_count: levelCount, min_sigma: minSigma, rules: row.rules.trim(), n, r });
  }
  const thresholds = tiers.map((tier) => tier.min_sigma).filter((value) => value !== null);
  if (new Set(thresholds).size !== thresholds.length) return `Con ${levelCount} niveles hay sigmas repetidas.`;
  return tiers;
};

/** Alta de una versión de la tabla sigma → reglas, o corrección de los datos de su documento. */
export const WestgardPolicyDrawer = ({ open, editing, base, onClose, onSaved }: Props) => {
  const [form, setForm] = useState<FormState>(() => toForm(editing, base));
  const [openedFor, setOpenedFor] = useState<{ open: boolean; id: number | null }>({ open, id: editing?.id ?? null });
  const [saving, setSaving] = useState(false);

  if (openedFor.open !== open || openedFor.id !== (editing?.id ?? null)) {
    setOpenedFor({ open, id: editing?.id ?? null });
    if (open) setForm(toForm(editing, base));
  }

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const setRow = (levelCount: 2 | 3, key: number, patch: Partial<TierRow>) =>
    setForm((prev) => ({
      ...prev,
      tiers: { ...prev.tiers, [levelCount]: prev.tiers[levelCount].map((row) => (row.key === key ? { ...row, ...patch } : row)) },
    }));
  const addRow = (levelCount: 2 | 3) =>
    setForm((prev) => {
      const rows = prev.tiers[levelCount];
      return { ...prev, tiers: { ...prev.tiers, [levelCount]: [...rows.slice(0, -1), toRow({ n: levelCount }), rows[rows.length - 1]!] } };
    });
  const removeRow = (levelCount: 2 | 3, key: number) =>
    setForm((prev) => ({ ...prev, tiers: { ...prev.tiers, [levelCount]: prev.tiers[levelCount].filter((row) => row.key !== key) } }));

  const submit = async () => {
    if (form.document_code.trim().length < 3) return notifyError('Indique el documento.');
    if (!form.document_version.trim()) return notifyError('Indique la versión del documento.');
    setSaving(true);
    try {
      if (editing) {
        await updateWestgardPolicy(editing.id, {
          document_code: form.document_code.trim(),
          document_version: form.document_version.trim(),
          notes: form.notes.trim() || null,
        });
        notifySuccess('Versión actualizada.');
      } else {
        const two = parseTiers(form.tiers[2], 2);
        const three = parseTiers(form.tiers[3], 3);
        const problem = [two, three].find((value) => typeof value === 'string');
        if (problem) {
          notifyError(problem as string);
          return;
        }
        await createWestgardPolicy({
          document_code: form.document_code.trim(),
          document_version: form.document_version.trim(),
          valid_from: form.valid_from,
          notes: form.notes.trim() || null,
          tiers: [...(two as WestgardTier[]), ...(three as WestgardTier[])],
        });
        notifySuccess('Versión registrada.');
      }
      onSaved();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo guardar la versión.'));
    } finally {
      setSaving(false);
    }
  };

  const tierTable = (levelCount: 2 | 3) => {
    const rows = form.tiers[levelCount];
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className={qLabel}>{levelCount} niveles de control</span>
          {!editing && (
            <button type="button" className={aGhostButton.replace('px-3.5 py-2', 'px-2.5 py-1')} onClick={() => addRow(levelCount)}>
              <Plus size={14} /> Umbral
            </button>
          )}
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-100">
          <table className="w-full text-xs">
            <thead className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
              <tr>
                <th className="w-28 px-2 py-2 text-left">Sigma</th>
                <th className="px-2 py-2 text-left">Reglas</th>
                <th className="w-14 px-2 py-2">N</th>
                <th className="w-14 px-2 py-2">R</th>
                {!editing && <th className="w-9" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, index) => {
                const isFloor = index === rows.length - 1;
                const cell = `${aInput} px-2 py-1.5 text-xs`;
                return (
                  <tr key={row.key}>
                    <td className="px-2 py-1.5">
                      {isFloor ? (
                        <span className="text-slate-500">{rows.length > 1 ? 'Menor' : 'Toda sigma'}</span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-slate-400">≥</span>
                          <input className={cell} inputMode="decimal" disabled={Boolean(editing)} value={row.min_sigma} aria-label="Sigma mínima" onChange={(e) => setRow(levelCount, row.key, { min_sigma: e.target.value })} />
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <input className={cell} disabled={Boolean(editing)} value={row.rules} maxLength={80} aria-label="Reglas" placeholder="13s / 22s / R4s" onChange={(e) => setRow(levelCount, row.key, { rules: e.target.value })} />
                    </td>
                    <td className="px-2 py-1.5">
                      <input className={`${cell} text-center`} inputMode="numeric" disabled={Boolean(editing)} value={row.n} aria-label="N" onChange={(e) => setRow(levelCount, row.key, { n: e.target.value })} />
                    </td>
                    <td className="px-2 py-1.5">
                      <input className={`${cell} text-center`} inputMode="numeric" disabled={Boolean(editing)} value={row.r} aria-label="R" onChange={(e) => setRow(levelCount, row.key, { r: e.target.value })} />
                    </td>
                    {!editing && (
                      <td className="pr-1">
                        {!isFloor && (
                          <button type="button" className={aIconButton} title="Quitar umbral" aria-label="Quitar umbral" onClick={() => removeRow(levelCount, row.key)}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <QualityDrawer
      open={open}
      icon={ShieldCheck}
      eyebrow={EYEBROW}
      accent={ANALYTICAL}
      title={editing ? 'Datos del documento' : 'Nueva versión de reglas'}
      subtitle={
        editing
          ? `Vigente desde ${monthLabel(editing.valid_from)}. Las reglas no se modifican: un cambio es una versión nueva.`
          : 'Aplica a los meses que se capturen o corrijan desde la vigencia; lo ya evaluado conserva su versión.'
      }
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <button type="button" className={aGhostButton} onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <AnalyticalPrimaryButton onClick={submit} disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </AnalyticalPrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={qLabel} htmlFor="wg-doc">Documento</label>
            <input id="wg-doc" className={aInput} value={form.document_code} maxLength={40} onChange={(e) => set('document_code', e.target.value)} />
          </div>
          <div>
            <label className={qLabel} htmlFor="wg-version">Versión</label>
            <input id="wg-version" className={aInput} value={form.document_version} maxLength={60} placeholder="Ej. 05" onChange={(e) => set('document_version', e.target.value)} />
          </div>
          <div>
            <label className={qLabel} htmlFor="wg-from">Vigente desde</label>
            <MonthField id="wg-from" inputClassName={aInput} value={form.valid_from} disabled={Boolean(editing)} onChange={(value) => set('valid_from', value)} />
          </div>
        </div>
        {tierTable(2)}
        {tierTable(3)}
        <div>
          <label className={qLabel} htmlFor="wg-notes">Notas</label>
          <textarea id="wg-notes" className={`${aInput} min-h-[72px]`} value={form.notes} maxLength={500} onChange={(e) => set('notes', e.target.value)} />
        </div>
      </div>
    </QualityDrawer>
  );
};
