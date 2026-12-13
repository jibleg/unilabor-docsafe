import { ClipboardPen, Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  getCaptureSheet,
  listCaptureBranches,
  type CaptureBranch,
  type SheetItem,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { CaptureCard } from '../../components/analytical/CaptureCard';
import { AnalyticalPageHeader, EmptyState } from '../../components/analytical/ui/analyticalUi';
import {
  ANALYTICAL,
  aInput,
  branchButtonLabel,
  previousMonth,
  thisMonth,
} from '../../components/analytical/ui/analyticalStyles';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { notifyError } from '../../utils/notify';
import { matchesSearch } from '../../utils/search';
import { MonthField } from '../../components/MonthField';

type StatusFilter = 'pending' | 'all';

/** Captura mensual del químico: sus analitos de la sucursal elegida. */
const AnalyticalCapturePage = () => {
  const [branches, setBranches] = useState<CaptureBranch[] | null>(null);
  const [branchId, setBranchId] = useState('');
  const [month, setMonth] = useState(previousMonth);
  const [items, setItems] = useState<SheetItem[]>([]);
  /** Cambia en cada carga: las tarjetas se reinician con los datos recién traídos. */
  const [loadId, setLoadId] = useState(0);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');

  useEffect(() => {
    listCaptureBranches()
      .then((list) => {
        setBranches(list);
        setBranchId((current) => current || String(list[0]?.id ?? ''));
      })
      .catch((error) => {
        setBranches([]);
        notifyError(getApiErrorMessage(error, 'No se pudieron cargar las sucursales.'));
      });
  }, []);

  const load = useCallback(async () => {
    if (!branchId || !month) return;
    setLoading(true);
    try {
      setItems(await getCaptureSheet(Number(branchId), month));
      setLoadId((id) => id + 1);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo cargar la hoja de captura.'));
    } finally {
      setLoading(false);
    }
  }, [branchId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const replaceItem = (next: SheetItem) =>
    setItems((prev) => prev.map((item) => (item.branch_analyte_id === next.branch_analyte_id ? next : item)));

  const done = items.filter((item) => item.status === 'complete').length;
  const visible = items.filter(
    (item) => (filter === 'all' || item.status !== 'complete') && matchesSearch(search, item.analyte_name, item.area_name),
  );

  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={ClipboardPen}
        title="Captura mensual"
        subtitle="CV, media y media del grupo de comparación por nivel. El sistema calcula sesgo, sigma, dictamen y reglas."
      >
        <div className="flex flex-wrap items-center gap-3">
          {branches && branches.length > 1 && (
            <QualitySegmented
              accent={ANALYTICAL}
              size="field"
              ariaLabel="Sucursal"
              value={branchId}
              onChange={setBranchId}
              options={branches.map((b) => ({ value: String(b.id), label: branchButtonLabel(b.name), title: b.name }))}
            />
          )}
          {branches && branches.length === 1 && (
            <span className="rounded-xl bg-white/70 px-3 py-1.5 text-sm font-medium text-slate-700">{branches[0]!.name}</span>
          )}
          <MonthField
            inputClassName={aInput.replace('w-full', 'w-auto')}
            value={month}
            max={thisMonth()}
            aria-label="Mes"
            onChange={(value) => value && setMonth(value)}
          />
          {items.length > 0 && (
            <span className="text-sm text-slate-600">
              <span className="font-semibold tabular-nums text-slate-900">{done}</span> de {items.length} capturados
            </span>
          )}
        </div>
      </AnalyticalPageHeader>

      {branches !== null && !branches.length ? (
        <div className={qCard}>
          <EmptyState
            icon={ClipboardPen}
            title="No tiene analitos asignados"
            hint="Pida a Procedimientos Analíticos que le asigne los analitos que captura en cada sucursal."
          />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className={`${aInput} pl-9`} placeholder="Buscar analito" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <QualitySegmented
              accent={ANALYTICAL}
              size="field"
              ariaLabel="Estado"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'Todos' },
                { value: 'pending', label: 'Pendientes' },
              ]}
            />
          </div>
          {loading && !items.length ? (
            <p className="py-10 text-center text-sm text-slate-500">Cargando…</p>
          ) : !visible.length ? (
            <div className={qCard}>
              <EmptyState
                icon={ClipboardPen}
                title={items.length ? 'Nada pendiente' : 'Sin analitos en esta sucursal'}
                hint={items.length ? 'Todos los analitos del mes están capturados.' : undefined}
              />
            </div>
          ) : (
            <div className="space-y-4">
              {visible.map((item) => (
                <CaptureCard key={`${item.branch_analyte_id}-${loadId}`} item={item} month={month} onSaved={replaceItem} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default AnalyticalCapturePage;
