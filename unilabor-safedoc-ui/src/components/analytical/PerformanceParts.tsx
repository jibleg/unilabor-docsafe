import { AlertTriangle, ArrowRightLeft, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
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


const IndicatorCells = ({ row }: { row: Indicators }) => (
  <>
    <td className="px-3 py-2 text-right tabular-nums">{num(row.cv)}</td>
    <td className="px-3 py-2 text-center"><ConclusionBadge value={row.cv_conclusion} /></td>
    <td className="px-3 py-2 text-right tabular-nums">{num(row.bias)}</td>
    <td className="px-3 py-2 text-center"><ConclusionBadge value={row.bias_conclusion} /></td>
    <td className="px-3 py-2 text-right tabular-nums">{num(row.te)}</td>
    <td className="px-3 py-2 text-center"><ConclusionBadge value={row.te_conclusion} /></td>
    <td className="px-3 py-2 text-right"><SigmaValue sigma={row.sigma} /></td>
  </>
);

/** Indicadores por nivel y unificado, como en el ANA-REG-053. */
export const IndicatorsTable = ({ performance }: { performance: AnalytePerformance }) => (
  <div className="overflow-x-auto rounded-xl border border-slate-100">
    <table className="w-full text-xs">
      <thead className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
        <tr>
          <th className="px-3 py-2 text-left">Nivel</th>
          <th className="px-3 py-2 text-right">CV %</th>
          <th className="px-3 py-2" />
          <th className="px-3 py-2 text-right">Sesgo %</th>
          <th className="px-3 py-2" />
          <th className="px-3 py-2 text-right">ET %</th>
          <th className="px-3 py-2" />
          <th className="px-3 py-2 text-right">Sigma</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 text-slate-700">
        {performance.levels.map((level) => (
          <tr key={level.level}>
            <td className="px-3 py-2">Nivel {level.level}</td>
            <IndicatorCells row={level} />
          </tr>
        ))}
        <tr className="bg-lime-50/50 font-medium">
          <td className="px-3 py-2">Unificado</td>
          <IndicatorCells row={performance.unified} />
        </tr>
      </tbody>
    </table>
  </div>
);

/** Avisos del cálculo (nivel fuera, sigma < 4) y de la captura (n del grupo, niveles faltantes). */
export const AlertList = ({ item }: { item: SheetItem }) => {
  const messages = [...(item.performance?.alerts.map((alert) => alert.message) ?? []), ...item.warnings];
  if (!messages.length) return null;
  return (
    <ul className="space-y-1">
      {messages.map((message) => (
        <li key={message} className="flex items-start gap-1.5 text-xs text-amber-800">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {message}
        </li>
      ))}
    </ul>
  );
};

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

/** Regla de control que sale del mes, desde cuándo se configura y con qué versión del procedimiento. */
export const ControlRuleLine = ({ item }: { item: SheetItem }) => {
  const performance = item.performance;
  const control = item.control;
  if (!performance || !control) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-lime-100 bg-lime-50/40 px-3 py-2 text-xs text-slate-600">
      <span className="inline-flex items-center gap-1.5">
        <ShieldCheck size={14} className="text-lime-700" />
        <span className="font-semibold text-slate-800">{ruleText(performance.westgard)}</span>
      </span>
      <span>
        Configurar desde <span className="font-semibold text-slate-800">{monthLabel(control.applies_from)}</span>
      </span>
      <RuleChangedBadge control={control} />
      {control.previous && !control.changed && (
        <span className="text-slate-400">Igual que {monthLabel(control.previous.month)}</span>
      )}
      <span className="text-slate-400">
        {performance.sigma_label} · {control.policy_label}
      </span>
    </div>
  );
};
