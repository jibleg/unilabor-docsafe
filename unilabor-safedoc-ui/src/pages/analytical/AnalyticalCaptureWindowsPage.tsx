import { CalendarClock, LockOpen, Pencil } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAnalyticalCatalogs, type AnalyticalBranch } from '../../api/service.api-analytical';
import { endCaptureExtension, listCaptureWindows, type CaptureWindowItem } from '../../api/service.api-analytical-windows';
import { getApiErrorMessage } from '../../api/service.parsers';
import { MonthField } from '../../components/MonthField';
import { ANALYTICAL, aGhostButton, aIconButton, aInput, branchButtonLabel, monthLabel, previousMonth, thisMonth } from '../../components/analytical/ui/analyticalStyles';
import { AnalyticalPageHeader, AnalyticalPrimaryButton, AnalyticalToggle, EmptyState } from '../../components/analytical/ui/analyticalUi';
import { ExtensionModal } from '../../components/analytical/window/ExtensionModal';
import { WindowRuleModal } from '../../components/analytical/window/WindowRuleModal';
import { dayTimeLabel, instantLabel, isWindowOpen, scheduleLabel } from '../../components/analytical/window/windowFormat';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { confirmAction } from '../../utils/confirm';
import { notifyError, notifySuccess } from '../../utils/notify';
import { useHasPermission } from '../../utils/permissions';
import { AreaHeading } from '../../components/analytical/ui/AreaLabel';
import { areaStyle } from '../../components/analytical/ui/areaStyles';

type Dialog = { kind: 'rule' | 'extension'; items: CaptureWindowItem[] };

const canExtend = (item: CaptureWindowItem) => !item.locked && !isWindowOpen(item.status);

/** Estado de la captura del mes elegido: en firma, sin límite, abierta, por abrir o cerrada. */
const StateCell = ({ item }: { item: CaptureWindowItem }) => {
  const { status, locked } = item;
  if (locked) return <span className="text-slate-500">En firma o cerrado</span>;
  if (!status) return <span className="text-slate-500">Sin límite de fechas</span>;
  if (status.extension) {
    return (
      <span className="text-sky-800" title={`${status.extension.reason} · Abrió ${status.extension.opened_by_name ?? '—'}`}>
        <span className="font-medium">Extraordinaria</span> hasta {instantLabel(status.extension.closes_at)}
      </span>
    );
  }
  if (status.state === 'OPEN') return <span className="text-lime-800"><span className="font-medium">Abierta</span> hasta {instantLabel(status.closes_at)}</span>;
  if (status.state === 'UPCOMING') return <span className="text-slate-600">Abre el {instantLabel(status.opens_at)}</span>;
  return <span className="text-amber-800">Cerró el {instantLabel(status.closes_at)}</span>;
};

/** Periodo mensual de captura de cada analito por sucursal, y aperturas extraordinarias. */
const AnalyticalCaptureWindowsPage = () => {
  const canManage = useHasPermission('ANALYTICAL.CATALOG.MANAGE');
  const canUnlock = useHasPermission('ANALYTICAL.CAPTURE.UNLOCK');
  const [branches, setBranches] = useState<AnalyticalBranch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [month, setMonth] = useState(previousMonth);
  const [items, setItems] = useState<CaptureWindowItem[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  /** Última carga pedida: una respuesta atrasada de otra sucursal o mes se descarta. */
  const requestRef = useRef(0);

  useEffect(() => {
    getAnalyticalCatalogs()
      .then((catalogs) => {
        const list = catalogs.branches.filter((branch) => branch.active_analytes > 0);
        setBranches(list);
        setBranchId((current) => current || String(list[0]?.id ?? ''));
        if (!list.length) setLoading(false);
      })
      .catch((error) => {
        setLoading(false);
        notifyError(getApiErrorMessage(error, 'No se pudieron cargar las sucursales.'));
      });
  }, []);

  const load = useCallback(async () => {
    if (!branchId) return;
    const request = ++requestRef.current;
    setLoading(true);
    try {
      const list = await listCaptureWindows(Number(branchId), month);
      if (request === requestRef.current) setItems(list);
    } catch (error) {
      if (request === requestRef.current) notifyError(getApiErrorMessage(error, 'No se pudieron cargar los periodos de captura.'));
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [branchId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const byArea = useMemo(() => {
    const map = new Map<string, CaptureWindowItem[]>();
    for (const item of items) map.set(item.area_name, [...(map.get(item.area_name) ?? []), item]);
    return [...map.entries()];
  }, [items]);

  const chosen = items.filter((item) => selected.has(item.branch_analyte_id));
  const extendable = chosen.filter(canExtend);
  const branchName = branches.find((branch) => String(branch.id) === branchId)?.name ?? '';

  const toggle = (list: CaptureWindowItem[]) =>
    setSelected((prev) => {
      const copy = new Set(prev);
      const all = list.every((item) => copy.has(item.branch_analyte_id));
      list.forEach((item) => (all ? copy.delete(item.branch_analyte_id) : copy.add(item.branch_analyte_id)));
      return copy;
    });

  const onDone = () => {
    setDialog(null);
    setSelected(new Set());
    void load();
  };

  const endExtension = async (item: CaptureWindowItem) => {
    const extension = item.status?.extension;
    if (!extension) return;
    const ok = await confirmAction(
      'Cerrar la apertura extraordinaria',
      `${item.analyte_name}: ya no se podrá capturar ${monthLabel(month)} fuera del periodo.`,
      'Cerrar captura',
    );
    if (!ok) return;
    try {
      await endCaptureExtension(extension.id);
      notifySuccess('Apertura extraordinaria cerrada.');
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo cerrar la apertura.'));
    }
    void load();
  };

  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={CalendarClock}
        title="Periodo de captura"
        subtitle="Entre qué días y horas se captura cada analito, al mes siguiente del evaluado."
      >
        <div className="flex flex-wrap items-center gap-3">
          {branches.length > 0 && (
            <div className="overflow-x-auto">
              <QualitySegmented
                accent={ANALYTICAL}
                size="field"
                ariaLabel="Sucursal"
                value={branchId}
                onChange={(value) => {
                  if (value === branchId) return;
                  setItems([]);
                  setSelected(new Set());
                  setBranchId(value);
                }}
                options={branches.map((b) => ({ value: String(b.id), label: branchButtonLabel(b.name), title: b.name }))}
              />
            </div>
          )}
          <MonthField
            inputClassName={aInput.replace('w-full', 'w-auto')}
            value={month}
            max={thisMonth()}
            aria-label="Mes evaluado"
            onChange={(value) => {
              if (!value || value === month) return;
              setItems([]);
              setMonth(value);
            }}
          />
          {chosen.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              {canUnlock && extendable.length > 0 && (
                <button type="button" className={`${aGhostButton} h-[42px]`} onClick={() => setDialog({ kind: 'extension', items: extendable })}>
                  <LockOpen size={16} /> Apertura extraordinaria ({extendable.length})
                </button>
              )}
              {canManage && (
                <AnalyticalPrimaryButton className="h-[42px]" onClick={() => setDialog({ kind: 'rule', items: chosen })}>
                  <CalendarClock size={16} /> Definir periodo ({chosen.length})
                </AnalyticalPrimaryButton>
              )}
            </div>
          )}
        </div>
      </AnalyticalPageHeader>

      <div className={`${qCard} overflow-hidden`}>
        {loading && !items.length ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">Cargando…</p>
        ) : !items.length ? (
          <EmptyState icon={CalendarClock} title="Sin analitos en esta sucursal" hint="Se asignan en «Por sucursal»." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-sm">
              <thead className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                <tr>
                  <th className="w-16 px-4 py-2.5">
                    <AnalyticalToggle
                      label="Elegir todos"
                      checked={chosen.length === items.length}
                      onChange={() => toggle(items)}
                    />
                  </th>
                  <th className="px-2 py-2.5">Analito</th>
                  <th className="px-3 py-2.5">Apertura</th>
                  <th className="px-3 py-2.5">Cierre</th>
                  <th className="px-3 py-2.5">Horario</th>
                  <th className="px-3 py-2.5">Captura de {monthLabel(month)}</th>
                  <th className="w-24" />
                </tr>
              </thead>
              {byArea.map(([area, list]) => (
                <tbody key={area} className="divide-y divide-slate-100 border-b border-slate-100 last:border-b-0">
                  <tr className={areaStyle(area).tint}>
                    <td className="px-4 py-2">
                      <AnalyticalToggle
                        label={`Elegir ${area}`}
                        checked={list.every((item) => selected.has(item.branch_analyte_id))}
                        onChange={() => toggle(list)}
                      />
                    </td>
                    <td colSpan={6} className="px-2 py-2"><AreaHeading area={area} count={list.length} bare /></td>
                  </tr>
                  {list.map((item) => (
                    <tr key={item.branch_analyte_id} className={selected.has(item.branch_analyte_id) ? 'bg-lime-50/50' : ''}>
                      <td className="px-4 py-2.5">
                        <AnalyticalToggle
                          label={`Elegir ${item.analyte_name}`}
                          checked={selected.has(item.branch_analyte_id)}
                          onChange={() => toggle([item])}
                        />
                      </td>
                      <td className="px-2 py-2.5">
                        <p className="font-medium text-slate-800">{item.analyte_name}</p>
                        {item.asset_label && <p className="text-xs text-slate-500">{item.asset_label}</p>}
                      </td>
                      {item.rule ? (
                        <>
                          <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-700">{dayTimeLabel(item.rule.open_day, item.rule.open_time)}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-700">{dayTimeLabel(item.rule.close_day, item.rule.close_time)}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-700">{scheduleLabel(item.rule)}</td>
                        </>
                      ) : (
                        <td colSpan={3} className="px-3 py-2.5 text-slate-400">Sin periodo</td>
                      )}
                      <td className="px-3 py-2.5"><StateCell item={item} /></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        {canUnlock && canExtend(item) && (
                          <button
                            type="button"
                            className={aIconButton}
                            title="Apertura extraordinaria"
                            aria-label={`Apertura extraordinaria de ${item.analyte_name}`}
                            onClick={() => setDialog({ kind: 'extension', items: [item] })}
                          >
                            <LockOpen size={16} />
                          </button>
                        )}
                        {canUnlock && item.status?.extension && (
                          <button type="button" className="px-2 text-xs font-medium text-sky-800 hover:underline" onClick={() => void endExtension(item)}>
                            Cerrar
                          </button>
                        )}
                        {canManage && (
                          <button
                            type="button"
                            className={aIconButton}
                            title="Definir periodo"
                            aria-label={`Definir periodo de ${item.analyte_name}`}
                            onClick={() => setDialog({ kind: 'rule', items: [item] })}
                          >
                            <Pencil size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </div>

      {dialog?.kind === 'rule' && (
        <WindowRuleModal items={dialog.items} branchName={branchName} month={month} onClose={() => setDialog(null)} onSaved={onDone} />
      )}
      {dialog?.kind === 'extension' && (
        <ExtensionModal items={dialog.items} month={month} onClose={() => setDialog(null)} onOpened={onDone} />
      )}
    </div>
  );
};

export default AnalyticalCaptureWindowsPage;
