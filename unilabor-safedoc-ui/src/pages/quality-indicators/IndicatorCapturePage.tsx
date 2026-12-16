import { AlertTriangle, ClipboardPen, Info } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  endIndicatorUnlock,
  getIndicatorCapture,
  listIndicatorCaptureBranches,
  type CaptureItem,
  type IndicatorBranch,
} from '../../api/service.api-quality-indicators';
import { getApiErrorMessage } from '../../api/service.parsers';
import { CaptureList } from '../../components/quality/indicators/CaptureList';
import { EmptyNote } from '../../components/quality/indicators/IndicatorParts';
import { FREQUENCY_LABEL, initialPeriod } from '../../components/quality/indicators/indicatorFormat';
import { PeriodForm } from '../../components/quality/indicators/PeriodForm';
import { PeriodSelect } from '../../components/quality/indicators/PeriodSelect';
import { ResultHistoryModal } from '../../components/quality/indicators/ResultHistoryModal';
import { UnitYearBar } from '../../components/quality/indicators/UnitYearBar';
import { UnlockModal } from '../../components/quality/indicators/UnlockModal';
import { QualityPageHeader } from '../../components/quality/ui/QualityPageHeader';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { confirmAction } from '../../utils/confirm';
import { staleProps, useKeyedData } from '../../hooks/useKeyedData';
import { notifyError } from '../../utils/notify';
import { useHasPermission } from '../../utils/permissions';


interface Selection {
  id: number;
  period: string;
}

const selectionOf = (item: CaptureItem): Selection => ({ id: item.branch_indicator_id, period: initialPeriod(item) });

/** Captura de indicadores: a la izquierda los de la unidad; a la derecha, el periodo que se captura. */
const IndicatorCapturePage = () => {
  const canUnlock = useHasPermission('QUALITY.INDICATORS.UNLOCK');
  const canManage = useHasPermission('QUALITY.INDICATORS.MANAGE');
  const [branches, setBranches] = useState<IndicatorBranch[] | null>(null);
  const [branchId, setBranchId] = useState('');
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [selection, setSelection] = useState<Selection | null>(null);
  const [dialog, setDialog] = useState<'history' | 'unlock' | null>(null);
  const [branchesFailed, setBranchesFailed] = useState(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    listIndicatorCaptureBranches()
      .then((list) => {
        setBranches(list);
        setBranchId(String(list[0]?.id ?? ''));
      })
      .catch((error) => {
        setBranchesFailed(true);
        notifyError(getApiErrorMessage(error, 'No se pudieron cargar las unidades.'));
      });
  }, []);

  const fetchItems = useCallback(() => getIndicatorCapture(Number(branchId), year), [branchId, year]);
  const { data: items, ready, failed, reload, update } = useKeyedData(branchId && `${branchId}|${year}`, fetchItems, 'No se pudieron cargar los indicadores.');

  const onDirtyChange = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

  /** Antes de salir de un periodo con cambios sin guardar, pregunta. */
  const leave = async (go: () => void) => {
    if (dirtyRef.current && !(await confirmAction('Cambios sin guardar', 'Se perderá lo que escribió en este periodo.', 'Continuar sin guardar'))) return;
    go();
  };
  // Al cambiar de año se conserva el indicador; al cambiar de unidad se abre el primero.
  const item = items?.find((entry) => entry.branch_indicator_id === selection?.id) ?? items?.[0] ?? null;
  const chosen = item?.branch_indicator_id === selection?.id ? item?.periods.find((entry) => entry.period === selection?.period) : undefined;
  const period = chosen ?? (item && item.periods.find((entry) => entry.period === initialPeriod(item))) ?? null;
  const stale = staleProps(ready);

  const endUnlock = async () => {
    if (!period?.unlock) return;
    if (!(await confirmAction('Terminar la autorización', 'Ya no se podrá capturar este periodo fuera de plazo.', 'Terminar'))) return;
    try {
      await endIndicatorUnlock(period.unlock.id);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo terminar la autorización.'));
    }
    reload();
  };

  return (
    <div className="space-y-5">
      <QualityPageHeader icon={ClipboardPen} title="Captura de indicadores">
        {branches && branches.length > 0 && (
          <UnitYearBar
            branches={branches}
            branchId={branchId}
            year={year}
            onBranch={(value) => void leave(() => setBranchId(value))}
            onYear={(value) => void leave(() => setYear(value))}
          />
        )}
      </QualityPageHeader>

      {branches?.length === 0 ? (
        <div className={qCard}>
          <EmptyNote
            icon={ClipboardPen}
            title={canManage ? 'Ninguna unidad mide indicadores todavía' : 'No tiene indicadores asignados'}
            hint={canManage ? 'Se agregan en Configuración, «Por unidad».' : 'Quien administra los indicadores le asigna los de su unidad.'}
          />
        </div>
      ) : !items || !item || !period ? (
        <p className="py-10 text-center text-sm text-slate-500">
          {failed || branchesFailed ? 'No se pudieron cargar los indicadores.' : items?.length === 0 ? 'No hay indicadores en esta unidad.' : 'Cargando…'}
        </p>
      ) : (
        <div {...stale} className={`grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)] ${stale.className}`}>
          <CaptureList items={items} selectedId={item.branch_indicator_id} onSelect={(next) => next !== item && void leave(() => setSelection(selectionOf(next)))} />
          <article className={`${qCard} min-w-0 overflow-hidden`}>
            <header className="space-y-2 px-5 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="min-w-0 flex-1 basis-64 text-lg font-semibold leading-snug text-slate-900">{item.name}</h2>
                <PeriodSelect item={item} selected={period.period} onSelect={(next) => next !== period.period && void leave(() => setSelection({ id: item.branch_indicator_id, period: next }))} />
              </div>
              <p className="text-sm text-slate-600">
                {FREQUENCY_LABEL[item.frequency]} · {item.formula} · {item.responsibles.map((person) => person.full_name).join(', ') || 'Sin responsable asignado'}
              </p>
              {item.capture_notes && (
                <p className="flex items-start gap-1.5 text-sm text-slate-600"><Info size={15} className="mt-0.5 shrink-0 text-teal-700" aria-hidden /> {item.capture_notes}</p>
              )}
              {item.warnings.map((warning) => (
                <p key={warning} className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden /> {warning}
                </p>
              ))}
            </header>
            <div className="px-5 py-5">
              <PeriodForm
                key={`${item.branch_indicator_id}|${period.period}|${period.result?.version ?? 0}|${period.state}`}
                item={item}
                period={period}
                canUnlock={canUnlock}
                onDirtyChange={onDirtyChange}
                onHistory={() => setDialog('history')}
                onUnlock={() => setDialog('unlock')}
                onEndUnlock={() => void endUnlock()}
                onSaved={(saved) => {
                  update((current) => current.map((entry) => (entry.branch_indicator_id === saved.branch_indicator_id ? saved : entry)));
                  // Se queda en el periodo que se acaba de guardar, no salta al siguiente pendiente.
                  setSelection({ id: item.branch_indicator_id, period: period.period });
                  // Los avisos de quejas también cambian en el otro indicador del par.
                  if (saved.warnings.length || item.warnings.length) reload();
                }}
              />
            </div>
          </article>
        </div>
      )}

      {item && period && dialog === 'history' && <ResultHistoryModal item={item} period={period.period} onClose={() => setDialog(null)} />}
      {item && period && dialog === 'unlock' && (
        <UnlockModal
          item={item}
          period={period.period}
          onClose={() => setDialog(null)}
          onOpened={() => {
            setDialog(null);
            reload();
          }}
        />
      )}
    </div>
  );
};

export default IndicatorCapturePage;
