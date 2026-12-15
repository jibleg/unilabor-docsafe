import type { BoardItem, IndicatorBranch } from '../../../api/service.api-quality-indicators';
import { qCard } from '../ui/qualityStyles';
import { CELL, coverage, type ComparisonRow } from './boardModel';
import { IndicatorNumber } from './IndicatorParts';
import { FREQUENCY_LABEL, LIGHTS, branchLabel, targetText, valueText } from './indicatorFormat';

interface Props {
  branches: IndicatorBranch[];
  rows: ComparisonRow[];
  onOpen: (row: ComparisonRow) => void;
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500';

/** Acumulado del año de una unidad y cuántos periodos lo forman. */
const UnitResult = ({ item }: { item: BoardItem | undefined }) => {
  if (!item) return <span className="text-xs text-slate-500">No se mide</span>;
  if (!item.accumulated) return <span className="text-xs text-slate-500">Sin datos</span>;
  const { light, value } = item.accumulated;
  const { captured, due } = coverage(item);
  return (
    <span className="inline-flex flex-col items-center gap-0.5">
      <span className={`flex h-8 min-w-[84px] items-center justify-center whitespace-nowrap rounded-md px-2 text-sm font-semibold tabular-nums ${light ? CELL[light] : 'bg-slate-100 text-slate-700'}`} title={light ? LIGHTS[light].label : 'Sin evaluar'}>
        {valueText(item.kind, item.unit, value)}
        {light && <span className="sr-only">. {LIGHTS[light].label}</span>}
      </span>
      {item.periods.length > 1 && (
        <span className="text-xs tabular-nums text-slate-500" title="Periodos capturados de los que ya terminaron">{captured} de {due}</span>
      )}
    </span>
  );
};

const Name = ({ indicator }: { indicator: BoardItem }) => (
  <span className="flex items-center gap-3">
    <IndicatorNumber value={indicator.number} />
    <span className="min-w-0">
      <span className="block text-sm font-medium leading-snug text-slate-900">{indicator.name}</span>
      <span className="block text-xs text-slate-500">{indicator.process} · {FREQUENCY_LABEL[indicator.frequency]}</span>
    </span>
  </span>
);

/** Un renglón por indicador y una columna por unidad; en pantallas angostas, una tarjeta por indicador. */
export const ComparisonMatrix = ({ branches, rows, onOpen }: Props) => (
  <>
    <div className={`${qCard} relative hidden overflow-x-auto lg:block`}>
      <table className="w-full text-sm">
        <thead className="border-b border-slate-100 text-xs font-medium text-slate-600">
          <tr>
            <th className="min-w-[240px] px-4 py-2.5 text-left">Indicador</th>
            <th className="px-3 py-2.5 text-right">Meta</th>
            {branches.map((branch) => <th key={branch.id} className="px-2 py-2.5 text-center" title={branch.name}>{branchLabel(branch.name)}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row.indicator.id} className="cursor-pointer transition hover:bg-teal-50/40" onClick={() => onOpen(row)}>
              <td className="px-4 py-2"><button type="button" className={`w-full rounded-lg text-left ${FOCUS}`}><Name indicator={row.indicator} /></button></td>
              <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-600">{targetText(row.indicator, row.indicator.periods.at(-1)!.target)}</td>
              {branches.map((branch) => <td key={branch.id} className="px-2 py-2 text-center"><UnitResult item={row.units.get(branch.id)} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    <ul className="grid gap-3 md:grid-cols-2 lg:hidden">
      {rows.map((row) => (
        <li key={row.indicator.id}>
          <button type="button" onClick={() => onOpen(row)} className={`${qCard} h-full w-full space-y-3 p-4 text-left hover:border-teal-300 ${FOCUS}`}>
            <Name indicator={row.indicator} />
            <span className="block text-xs text-slate-600">Meta {targetText(row.indicator, row.indicator.periods.at(-1)!.target)}</span>
            <span className="grid grid-cols-3 gap-x-2 gap-y-3">
              {branches.map((branch) => (
                <span key={branch.id} className="flex flex-col items-center gap-1 text-center">
                  <span className="text-xs font-medium text-slate-600">{branchLabel(branch.name)}</span>
                  <UnitResult item={row.units.get(branch.id)} />
                </span>
              ))}
            </span>
          </button>
        </li>
      ))}
    </ul>
  </>
);
