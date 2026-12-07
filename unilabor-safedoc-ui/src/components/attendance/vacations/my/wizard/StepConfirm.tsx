import { AlertTriangle, Palmtree, Send } from 'lucide-react';
import type { DraftEvaluation } from '../../../../../types/vacations';
import { fmtDays } from '../useCountUp';
import { DayChips } from './DayChips';

interface StepConfirmProps {
  kindLabel: string;
  semesterLabel: string;
  addList: string[];
  removeList: string[];
  evaluation: DraftEvaluation;
  reason: string;
  signature: string;
}

/** Paso 5: resumen de lo que recibirá RH antes de enviar. */
export const StepConfirm = ({ kindLabel, semesterLabel, addList, removeList, evaluation, reason, signature }: StepConfirmProps) => {
  const total = addList.length + removeList.length;
  const left = evaluation.allotment.available_days - evaluation.net_days;
  return (
    <div className="overflow-hidden rounded-3xl bg-emerald-50">
      <div className="relative overflow-hidden bg-emerald-500 px-5 py-5 text-white sm:px-6">
        <Palmtree className="myv-sway pointer-events-none absolute -bottom-4 right-3 text-white/20" size={96} aria-hidden="true" />
        <p className="relative inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold uppercase tracking-widest">
          <Send size={12} aria-hidden="true" /> {kindLabel} · {semesterLabel}
        </p>
        <p className="relative mt-3 flex items-baseline gap-2">
          <span className="text-5xl font-black tabular-nums leading-none">{total}</span>
          <span className="text-sm font-semibold text-white/90">día{total === 1 ? '' : 's'}</span>
        </p>
      </div>
      <div className="space-y-4 px-5 py-5 sm:px-6">
        <DayChips addList={addList} removeList={removeList} />
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[
            ['Descuenta', fmtDays(evaluation.net_days), 'text-pink-600'],
            ['Cupo libre', fmtDays(evaluation.allotment.available_days), 'text-violet-600'],
            ['Te quedarían', fmtDays(left), left < 0 ? 'text-rose-600' : 'text-emerald-600'],
          ].map(([label, value, tone]) => (
            <div key={label} className="rounded-2xl bg-white px-2 py-2">
              <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className={`text-xl font-black ${tone}`}>{value}</dd>
            </div>
          ))}
        </dl>
        {evaluation.warnings.length ? (
          <ul className="space-y-1 rounded-2xl bg-amber-100 px-4 py-2.5 text-[11px] font-medium text-amber-900">
            {evaluation.warnings.map((warning) => (
              <li key={warning} className="flex items-start gap-1.5">
                <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden="true" /> {warning}
              </li>
            ))}
          </ul>
        ) : null}
        {reason.trim() ? (
          <div className="rounded-2xl bg-white px-4 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Motivo</p>
            <p className="mt-0.5 text-xs text-slate-800">{reason.trim()}</p>
          </div>
        ) : null}
        <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-2.5">
          <img src={signature} alt="Tu firma" className="h-12 w-32 object-contain" />
          <p className="text-[11px] text-slate-500">RH recibirá el formato REH-REG-016 con tu firma.</p>
        </div>
      </div>
    </div>
  );
};
