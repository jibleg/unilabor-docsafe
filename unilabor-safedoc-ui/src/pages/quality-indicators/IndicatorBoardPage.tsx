import { BarChart3, FileText, Gauge, Table2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  getIndicatorBoard,
  getIndicatorSheetUrl,
  listIndicatorBoardBranches,
  type BoardItem,
  type IndicatorBranch,
} from '../../api/service.api-quality-indicators';
import { getApiErrorMessage } from '../../api/service.parsers';
import { BoardDetail } from '../../components/quality/indicators/BoardDetail';
import { BoardMatrix } from '../../components/quality/indicators/BoardMatrix';
import { CELL, countGroups, groupOf, type BoardGroup } from '../../components/quality/indicators/boardModel';
import { EmptyNote } from '../../components/quality/indicators/IndicatorParts';
import { IndicatorChartModal } from '../../components/quality/indicators/IndicatorChartModal';
import { IndicatorDetailDrawer } from '../../components/quality/indicators/IndicatorDetailDrawer';
import { UnitYearBar } from '../../components/quality/indicators/UnitYearBar';
import { QualityPageHeader } from '../../components/quality/ui/QualityPageHeader';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { qCard, qGhostButton } from '../../components/quality/ui/qualityStyles';
import { staleProps, useKeyedData } from '../../hooks/useKeyedData';
import { notifyError } from '../../utils/notify';

const GROUPS: Array<{ key: BoardGroup; label: string; swatch: string }> = [
  { key: 'GREEN', label: 'Cumplen la meta', swatch: CELL.GREEN },
  { key: 'YELLOW', label: 'Cerca de la meta', swatch: CELL.YELLOW },
  { key: 'RED', label: 'No cumplen', swatch: CELL.RED },
  { key: 'NONE', label: 'Sin datos', swatch: 'border border-dashed border-slate-400' },
];

/** Tablero de indicadores: el año completo de una unidad, con su semáforo y la ficha de cada indicador. */
const IndicatorBoardPage = () => {
  const [branches, setBranches] = useState<IndicatorBranch[] | null>(null);
  const [branchId, setBranchId] = useState('');
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [group, setGroup] = useState<BoardGroup | null>(null);
  // Por número de ficha: al cambiar de unidad o de año se sigue viendo el mismo indicador.
  const [selected, setSelected] = useState<number | null>(null);
  const [chartOpen, setChartOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [branchesFailed, setBranchesFailed] = useState(false);

  useEffect(() => {
    listIndicatorBoardBranches()
      .then((list) => {
        setBranches(list);
        setBranchId(String(list[0]?.id ?? ''));
      })
      .catch((error) => {
        setBranchesFailed(true);
        notifyError(getApiErrorMessage(error, 'No se pudieron cargar las unidades.'));
      });
  }, []);

  const fetchBoard = useCallback(() => getIndicatorBoard(Number(branchId), year), [branchId, year]);
  const { data: items, ready, failed } = useKeyedData(branchId && `${branchId}|${year}`, fetchBoard, 'No se pudo cargar el tablero.');

  const openPdf = async (branchIndicatorId?: number) => {
    setOpening(true);
    try {
      const url = await getIndicatorSheetUrl(Number(branchId), year, branchIndicatorId);
      window.open(url, '_blank', 'noopener');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo generar la ficha en PDF.'));
    } finally {
      setOpening(false);
    }
  };

  const branchName = branches?.find((branch) => String(branch.id) === branchId)?.name ?? '';
  const stale = staleProps(ready);
  const counts = countGroups(items ?? []);
  const shown = group ? (items ?? []).filter((item) => groupOf(item) === group) : (items ?? []);
  const item = shown.find((entry) => entry.number === selected) ?? shown[0];
  const select = (next: BoardItem) => setSelected(next.number);
  const openItemPdf = () => void openPdf(item?.branch_indicator_id);

  return (
    <div className="space-y-5">
      <QualityPageHeader
        icon={Gauge}
        title="Tablero de indicadores"
        subtitle="Los totales cuentan el acumulado del año de cada indicador."
        actions={
          items && items.length > 0 ? (
            <button type="button" className={`${qGhostButton} h-[42px]`} disabled={opening || !ready} onClick={() => void openPdf()} title="Las fichas de todos los indicadores de la unidad en un solo PDF">
              <FileText size={16} /> {opening ? 'Generando…' : 'Todas las fichas'}
            </button>
          ) : undefined
        }
      >
        {branches && branches.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <UnitYearBar
              branches={branches}
              branchId={branchId}
              year={year}
              onBranch={setBranchId}
              onYear={setYear}
            />
            <QualitySegmented
              size="field"
              ariaLabel="Vista"
              value={view}
              onChange={setView}
              options={[
                { value: 'chart', label: 'GRÁFICA', icon: BarChart3 },
                { value: 'table', label: 'TABLA', icon: Table2 },
              ]}
            />
          </div>
        )}
      </QualityPageHeader>

      {branches?.length === 0 ? (
        <div className={qCard}><EmptyNote icon={Gauge} title="Ninguna unidad mide indicadores todavía" hint="Se agregan en Configuración, «Por unidad»." /></div>
      ) : !items ? (
        <p className="py-10 text-center text-sm text-slate-500">{failed || branchesFailed ? 'No se pudo cargar el tablero.' : 'Cargando…'}</p>
      ) : (
        <div {...stale} className={`space-y-5 ${stale.className}`}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Filtrar por resultado acumulado del año">
            {GROUPS.map(({ key, label, swatch }) => (
              <button
                key={key}
                type="button"
                aria-pressed={group === key}
                disabled={counts[key] === 0 && group !== key}
                onClick={() => setGroup(group === key ? null : key)}
                className={`${qCard} px-4 py-3 text-left enabled:hover:border-teal-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${group === key ? 'border-teal-600 ring-1 ring-teal-600' : ''}`}
              >
                <span className="block text-2xl font-semibold tabular-nums text-slate-900">{counts[key]}</span>
                <span className="mt-0.5 flex items-center gap-2 text-sm text-slate-600"><span className={`h-3 w-3 shrink-0 rounded ${swatch}`} aria-hidden /> {label}</span>
              </button>
            ))}
          </div>
          {item ? (
            view === 'chart' ? (
              <BoardDetail items={shown} item={item} year={year} opening={opening} onSelect={select} onPdf={openItemPdf} onDetail={() => setDetailOpen(true)} />
            ) : (
              <BoardMatrix
                items={shown}
                onOpen={(next) => {
                  select(next);
                  // Sin datos no hay qué graficar: va directo al detalle.
                  if (next.accumulated) setChartOpen(true);
                  else setDetailOpen(true);
                }}
              />
            )
          ) : (
            <p className={`${qCard} px-6 py-10 text-center text-sm text-slate-600`}>{group ? 'Ningún indicador de esta unidad está en ese grupo.' : 'No hay indicadores en esta unidad.'}</p>
          )}
        </div>
      )}

      {chartOpen && item?.accumulated && (
        <IndicatorChartModal
          item={item}
          accumulated={item.accumulated}
          branchName={branchName}
          year={year}
          opening={opening}
          onPdf={openItemPdf}
          onDetail={() => setDetailOpen(true)}
          onClose={() => setChartOpen(false)}
        />
      )}
      {item && (
        <IndicatorDetailDrawer
          open={detailOpen}
          item={item}
          branchName={branchName}
          year={year}
          opening={opening}
          onPdf={openItemPdf}
          onClose={() => setDetailOpen(false)}
        />
      )}
    </div>
  );
};

export default IndicatorBoardPage;
