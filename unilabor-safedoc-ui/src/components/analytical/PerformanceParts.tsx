import { ArrowRightLeft, CheckCircle2, XCircle } from 'lucide-react';
import type { AnalytePerformance, Conclusion, ControlRuleContext, Indicators, SheetItem } from '../../api/service.api-analytical';
import { monthLabel, num, ruleText } from './ui/analyticalStyles';

/** «A» verde / «R» rosa / «—» sin índice (sin límite de CV o sesgo). */
export const ConclusionBadge = ({ value }: { value: Conclusion | null }) =>
  value === null ? (
    <span className="text-slate-400">—</span>
  ) : (
    <span
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1 text-[11px] font-bold ${
        value === 'A' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
      }`}
      title={value === 'A' ? 'Aceptable' : 'Rechazado'}
    >
      {value}
    </span>
  );

/** Dictamen del analito (sale del unificado). */
export const VerdictBadge = ({ verdict }: { verdict: Conclusion }) =>
  verdict === 'A' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
      <CheckCircle2 size={13} /> Aceptable
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
      <XCircle size={13} /> No aceptable
    </span>
  );

/** Sigma con color: verde ≥ 6, lima ≥ 5, ámbar ≥ 4, rosa < 4. */
export const SigmaValue = ({ sigma }: { sigma: number }) => {
  const tone =
    sigma >= 6 ? 'text-emerald-700' : sigma >= 5 ? 'text-lime-700' : sigma >= 4 ? 'text-amber-700' : 'text-rose-700';
  return <span className={`font-semibold tabular-nums ${tone}`}>{num(sigma)}</span>;
};

/** Valor con su conclusión al lado; en rojo si quedó fuera de lo permitido. */
const IndicatorCell = ({ value, conclusion }: { value: number; conclusion: Conclusion | null }) => (
  <td className="px-3 py-2.5">
    <span className="flex items-center justify-end gap-2">
      <span className={`tabular-nums ${conclusion === 'R' ? 'font-semibold text-rose-700' : ''}`}>{num(value)}</span>
      <ConclusionBadge value={conclusion} />
    </span>
  </td>
);

const IndicatorCells = ({ row }: { row: Indicators }) => (
  <>
    <IndicatorCell value={row.cv} conclusion={row.cv_conclusion} />
    <IndicatorCell value={row.bias} conclusion={row.bias_conclusion} />
    <IndicatorCell value={row.te} conclusion={row.te_conclusion} />
    <td className="px-3 py-2.5 text-right"><SigmaValue sigma={row.sigma} /></td>
  </>
);

/** Indicadores por nivel y unificado, como en el ANA-REG-053, contra lo permitido. Deja pasar la rueda del mouse al panel. */
export const IndicatorsTable = ({
  performance,
  limit,
}: {
  performance: Pick<AnalytePerformance, 'levels' | 'unified'>;
  limit: Pick<NonNullable<SheetItem['limit']>, 'allowable_cv' | 'allowable_bias' | 'allowable_te'> | null;
}) => (
  <div className="overflow-x-auto overflow-y-hidden overscroll-y-auto! rounded-xl border border-slate-200/80">
    <table className="w-full text-sm">
      <thead className="text-xs text-slate-500">
        <tr className="border-b border-slate-100">
          <th className="px-3 py-2 text-left font-medium">Nivel</th>
          <th className="px-3 py-2 text-right font-medium">CV %</th>
          <th className="px-3 py-2 text-right font-medium">Sesgo %</th>
          <th className="px-3 py-2 text-right font-medium">ET %</th>
          <th className="px-3 py-2 text-right font-medium">Sigma</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 text-slate-700">
        {performance.levels.map((level) => (
          <tr key={level.level}>
            <td className="px-3 py-2.5">Nivel {level.level}</td>
            <IndicatorCells row={level} />
          </tr>
        ))}
        <tr className="bg-lime-50/50 font-medium text-slate-900">
          <td className="px-3 py-2.5">Unificado</td>
          <IndicatorCells row={performance.unified} />
        </tr>
        {limit && (
          <tr className="text-slate-500">
            <td className="px-3 py-2.5">Permitido</td>
            {[limit.allowable_cv, limit.allowable_bias, limit.allowable_te].map((value, i) => (
              // El margen deja la cifra alineada con las de arriba, que llevan su A/R.
              <td key={i} className="py-2.5 pl-3 pr-10 text-right tabular-nums">{num(value)}</td>
            ))}
            <td />
          </tr>
        )}
      </tbody>
    </table>
  </div>
);

/** «Cambia» cuando la regla no es la del mes anterior. */
export const RuleChangedBadge = ({ control }: { control: ControlRuleContext }) =>
  control.changed && control.previous ? (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
      title={`En ${monthLabel(control.previous.month)}: ${ruleText(control.previous)}`}
    >
      <ArrowRightLeft size={11} /> Cambia
    </span>
  ) : null;
