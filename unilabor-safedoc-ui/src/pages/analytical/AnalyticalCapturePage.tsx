import { Ban, ClipboardPen } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getCaptureSheet,
  listCaptureBranches,
  type CaptureBranch,
  type SheetItem,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { CaptureAnalyteList } from '../../components/analytical/CaptureAnalyteList';
import { CaptureForm } from '../../components/analytical/CaptureForm';
import { NoDataModal } from '../../components/analytical/NoDataModal';
import { AnalyticalPageHeader, EmptyState } from '../../components/analytical/ui/analyticalUi';
import {
  ANALYTICAL,
  aGhostButton,
  aInput,
  branchButtonLabel,
  isResolved,
  previousMonth,
  thisMonth,
} from '../../components/analytical/ui/analyticalStyles';
import { isCaptureOpen } from '../../components/analytical/window/windowFormat';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { confirmAction } from '../../utils/confirm';
import { notifyError } from '../../utils/notify';
import { MonthField } from '../../components/MonthField';

/** Se puede capturar y todavía falta. */
const isPending = (item: SheetItem) => !isResolved(item) && isCaptureOpen(item) && item.limit !== null;

/** Siguiente analito por capturar después de `id`, dando la vuelta a la lista. */
const nextPending = (items: SheetItem[], id: number | null) => {
  const from = items.findIndex((item) => item.branch_analyte_id === id) + 1;
  return [...items.slice(from), ...items.slice(0, from)].find((item) => item.branch_analyte_id !== id && isPending(item));
};

/** Con cuál se continúa: el siguiente pendiente o, si ya no hay, el que sigue en la lista. */
const nextToCapture = (items: SheetItem[], index: number) =>
  nextPending(items, items[index]!.branch_analyte_id) ?? items[index + 1] ?? null;

/** Captura mensual del químico: elige un analito de la lista y captura solo ese. */
const AnalyticalCapturePage = () => {
  const [branches, setBranches] = useState<CaptureBranch[] | null>(null);
  const [branchId, setBranchId] = useState('');
  const [month, setMonth] = useState(previousMonth);
  const [items, setItems] = useState<SheetItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draftIds, setDraftIds] = useState<ReadonlySet<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [noDataOpen, setNoDataOpen] = useState(false);
  /** Última carga pedida: una respuesta atrasada de otro mes o sucursal se descarta. */
  const requestRef = useRef(0);
  /** Analito abierto con «Guardar y continuar»: al mostrarse recibe el cursor en su primer campo. */
  const focusIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (selectedId === null || focusIdRef.current !== selectedId) return;
    focusIdRef.current = null;
    document.querySelector<HTMLInputElement>(`[data-capture-id="${selectedId}"] input:not(:disabled)`)?.focus();
  }, [selectedId]);

  useEffect(() => {
    listCaptureBranches()
      .then((list) => {
        setBranches(list);
        setBranchId((current) => current || String(list[0]?.id ?? ''));
        if (!list.length) setLoading(false);
      })
      .catch((error) => {
        setBranches([]);
        setLoading(false);
        notifyError(getApiErrorMessage(error, 'No se pudieron cargar las sucursales.'));
      });
  }, []);

  const load = useCallback(async () => {
    if (!branchId || !month) return;
    const request = ++requestRef.current;
    setLoading(true);
    try {
      const list = await getCaptureSheet(Number(branchId), month);
      if (request !== requestRef.current) return;
      setItems(list);
      setSelectedId((current) =>
        list.some((item) => item.branch_analyte_id === current)
          ? current
          : ((nextPending(list, null) ?? list[0])?.branch_analyte_id ?? null),
      );
    } catch (error) {
      if (request === requestRef.current) notifyError(getApiErrorMessage(error, 'No se pudo cargar la hoja de captura.'));
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [branchId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Cambiar de sucursal o mes vacía la hoja: lo escrito sin guardar pertenece a la anterior. */
  const changeSheet = async (apply: () => void) => {
    if (
      draftIds.size &&
      !(await confirmAction('Hay capturas sin guardar', 'Si cambia de sucursal o de mes se pierde lo que escribió.', 'Cambiar sin guardar'))
    ) {
      return;
    }
    setItems([]);
    setSelectedId(null);
    setDraftIds(new Set());
    apply();
  };

  const onDraftChange = useCallback((id: number, draft: boolean) => {
    setDraftIds((prev) => {
      if (prev.has(id) === draft) return prev;
      const copy = new Set(prev);
      if (draft) copy.add(id);
      else copy.delete(id);
      return copy;
    });
  }, []);

  const onSaved = (saved: SheetItem, continueTo: SheetItem | null) => {
    setItems((prev) => prev.map((item) => (item.branch_analyte_id === saved.branch_analyte_id ? saved : item)));
    if (continueTo) {
      focusIdRef.current = continueTo.branch_analyte_id;
      setSelectedId((current) => (current === saved.branch_analyte_id ? continueTo.branch_analyte_id : current));
    }
  };

  /** Analitos que pueden registrarse «sin datos»: sin niveles capturados, sin justificación y con el mes abierto. */
  const noDataCandidates = items.filter((item) => !item.levels.length && !item.no_data && isCaptureOpen(item));
  const branchName = branches?.find((b) => String(b.id) === branchId)?.name ?? '';
  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={ClipboardPen}
        title="Captura mensual"
      >
        <div className="flex flex-wrap items-center gap-3">
          {branches && branches.length > 1 && (
            <QualitySegmented
              accent={ANALYTICAL}
              size="field"
              ariaLabel="Sucursal"
              value={branchId}
              onChange={(value) => value !== branchId && void changeSheet(() => setBranchId(value))}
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
            onChange={(value) => value && value !== month && void changeSheet(() => setMonth(value))}
          />
          {noDataCandidates.length > 0 && (
            <button
              type="button"
              onClick={() => setNoDataOpen(true)}
              title="Registrar analitos sin datos este mes, con justificación"
              className={`${aGhostButton} h-[42px] sm:ml-auto`}
            >
              <Ban size={16} /> Registrar sin datos
            </button>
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
      ) : !items.length ? (
        <div className={qCard}>
          {loading ? (
            <p className="py-12 text-center text-sm text-slate-500">Cargando…</p>
          ) : (
            <EmptyState icon={ClipboardPen} title="Sin analitos en esta sucursal" />
          )}
        </div>
      ) : (
        <div className={`${qCard} grid overflow-hidden lg:grid-cols-[260px_minmax(0,1fr)]`}>
          <div className="border-b border-slate-100 lg:border-b-0 lg:border-r">
            <CaptureAnalyteList items={items} selectedId={selectedId} draftIds={draftIds} onSelect={setSelectedId} />
          </div>
          <div className="min-w-0">
            {items.map((item, index) => (
              <CaptureForm
                key={`${branchId}-${month}-${item.branch_analyte_id}`}
                item={item}
                month={month}
                active={item.branch_analyte_id === selectedId}
                next={nextToCapture(items, index)}
                onSaved={onSaved}
                onDraftChange={onDraftChange}
                onReload={() => void load()}
              />
            ))}
          </div>
        </div>
      )}
      {noDataOpen && (
        <NoDataModal
          branchId={Number(branchId)}
          branchName={branchName}
          month={month}
          candidates={noDataCandidates}
          onClose={() => setNoDataOpen(false)}
          onSaved={() => {
            setNoDataOpen(false);
            void load();
          }}
        />
      )}
    </div>
  );
};

export default AnalyticalCapturePage;
