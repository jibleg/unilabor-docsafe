import { Pencil, SlidersHorizontal } from 'lucide-react';
import { useCallback, useState } from 'react';
import { listBranchSettings, type IndicatorConfiguration } from '../../../api/service.api-quality-indicators';
import { staleProps, useKeyedData } from '../../../hooks/useKeyedData';
import { Toggle } from '../../Toggle';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { QualitySegmented } from '../ui/QualitySegmented';
import { qCard, qIconButton } from '../ui/qualityStyles';
import { BranchSettingsModal } from './BranchSettingsModal';
import { IndicatorNumber } from './IndicatorParts';
import { branchLabel, monthText } from './indicatorFormat';

const dueDaysText = (days: number | null) => (days ? `${days} ${days === 1 ? 'día' : 'días'}` : 'Sin límite');

/** Qué mide cada unidad: plazo, inicio y responsables. Se edita uno o varios a la vez. */
export const BranchSettingsPanel = ({ configuration }: { configuration: IndicatorConfiguration }) => {
  const { indicators, branches, candidates } = configuration;
  const [branchId, setBranchId] = useState(() => String(branches[0]?.id ?? ''));
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [editing, setEditing] = useState<number[] | null>(null);

  const fetchSettings = useCallback(() => listBranchSettings(Number(branchId)), [branchId]);
  const { data: settings, ready, failed, reload } = useKeyedData(branchId, fetchSettings, 'No se pudo cargar la configuración de la unidad.');
  const rows = (settings ?? []).flatMap((setting) => {
    const indicator = indicators.find((item) => item.id === setting.indicator_id);
    return indicator ? [{ indicator, setting }] : [];
  });
  const branch = branches.find((item) => String(item.id) === branchId);
  const toggle = (ids: number[]) =>
    setSelected((current) => {
      const copy = new Set(current);
      const all = ids.every((id) => copy.has(id));
      ids.forEach((id) => (all ? copy.delete(id) : copy.add(id)));
      return copy;
    });
  const stale = staleProps(ready || failed);
  const editingRows = rows.filter(({ indicator }) => editing?.includes(indicator.id));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-full overflow-x-auto whitespace-nowrap [&>*]:w-max">
          <QualitySegmented
            size="field"
            ariaLabel="Unidad"
            value={branchId}
            onChange={(value) => {
              if (value === branchId) return;
              setSelected(new Set());
              setBranchId(value);
            }}
            options={branches.map((item) => ({ value: String(item.id), label: branchLabel(item.name), title: item.name }))}
          />
        </div>
        {selected.size > 0 && (
          <QualityPrimaryButton className="h-[42px]" onClick={() => setEditing([...selected])}>
            <SlidersHorizontal size={16} /> Configurar ({selected.size})
          </QualityPrimaryButton>
        )}
      </div>

      <div {...stale} className={`${qCard} relative overflow-x-auto ${stale.className}`}>
        {!settings ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">{failed ? 'No se pudo cargar la unidad.' : 'Cargando…'}</p>
        ) : (
          <table className="w-full text-sm md:table-fixed lg:min-w-[820px]">
            <thead className="border-b border-slate-100 text-left text-xs font-medium text-slate-600">
              <tr>
                <th className="w-16 px-4 py-2.5">
                  <Toggle module="QUALITY" ariaLabel="Elegir todos" checked={rows.length > 0 && selected.size === rows.length} onChange={() => toggle(rows.map(({ indicator }) => indicator.id))} />
                </th>
                <th className="px-2 py-2.5">Indicador</th>
                <th className="hidden w-28 px-3 py-2.5 md:table-cell">Plazo</th>
                <th className="hidden w-28 px-3 py-2.5 md:table-cell">Desde</th>
                <th className="hidden w-[28%] px-3 py-2.5 md:table-cell">Responsables</th>
                <th className="w-14" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(({ indicator, setting }) => (
                <tr key={indicator.id} className={selected.has(indicator.id) ? 'bg-teal-50/50' : ''}>
                  <td className="px-4 py-2.5">
                    <Toggle module="QUALITY" ariaLabel={`Elegir ${indicator.name}`} checked={selected.has(indicator.id)} onChange={() => toggle([indicator.id])} />
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="flex items-center gap-3">
                      <IndicatorNumber value={indicator.number} />
                      <span className="min-w-0">
                        <span className={`block font-medium ${setting.is_active ? 'text-slate-900' : 'text-slate-500'}`}>{indicator.name}</span>
                        <span className="block text-xs text-slate-600 md:hidden">
                          {setting.is_active
                            ? `${dueDaysText(setting.due_days)} · ${setting.responsibles.map((person) => person.full_name).join(', ') || 'Sin responsable'}`
                            : 'No se mide en esta unidad'}
                        </span>
                      </span>
                    </span>
                  </td>
                  {setting.is_active ? (
                    <>
                      <td className="hidden whitespace-nowrap px-3 py-2.5 text-slate-700 md:table-cell">{dueDaysText(setting.due_days)}</td>
                      <td className="hidden whitespace-nowrap px-3 py-2.5 text-slate-700 md:table-cell">{setting.start_month && monthText(setting.start_month)}</td>
                      <td className="hidden px-3 py-2.5 text-slate-700 md:table-cell">
                        {setting.responsibles.map((person) => person.full_name).join(', ') || <span className="text-amber-800">Sin responsable</span>}
                      </td>
                    </>
                  ) : (
                    <td colSpan={3} className="hidden px-3 py-2.5 text-slate-500 md:table-cell">No se mide en esta unidad</td>
                  )}
                  <td className="px-3 py-2.5 text-right">
                    <button type="button" className={qIconButton} title="Configurar" aria-label={`Configurar ${indicator.name}`} onClick={() => setEditing([indicator.id])}>
                      <Pencil size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {branch && editingRows.length > 0 && (
        <BranchSettingsModal
          branch={branch}
          items={editingRows}
          candidates={candidates}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setSelected(new Set());
            reload();
          }}
        />
      )}
    </div>
  );
};
