import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { BoardItem, Light } from '../../../api/service.api-quality-indicators';
import { qLabel } from '../ui/qualityStyles';
import { LIGHTS, numberText, targetText, valueText } from './indicatorFormat';

/** Punto del semáforo; el texto va en el título y para lectores de pantalla. */
export const LightDot = ({ light, text }: { light: Light | null; text?: string }) => {
  const label = text ?? (light ? LIGHTS[light].label : 'Sin evaluar');
  return (
    <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${light ? LIGHTS[light].dot : 'bg-slate-300'}`} title={label}>
      <span className="sr-only">{label}</span>
    </span>
  );
};

/** Número del indicador en la ficha (IND 1 a IND 14). */
export const IndicatorNumber = ({ value, active = false }: { value: number; active?: boolean }) => (
  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular-nums ${active ? 'bg-teal-700 text-white' : 'bg-teal-50 text-teal-800'}`}>
    {value}
  </span>
);

/** Acumulado del año con su meta y su semáforo. */
export const AccumulatedSummary = ({ item, accumulated }: { item: BoardItem; accumulated: NonNullable<BoardItem['accumulated']> }) => (
  <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
    <span className="text-3xl font-semibold tabular-nums text-slate-900">{valueText(item.kind, item.unit, accumulated.value)}</span>
    <span className="text-sm text-slate-600">
      <span className="block font-medium text-slate-800">Acumulado del año</span>
      <span className="block tabular-nums">
        {numberText(accumulated.numerator)}{accumulated.denominator !== null && ` / ${numberText(accumulated.denominator)}`}
        {accumulated.target !== null && ` · Meta ${targetText(item, accumulated.target)}`}
      </span>
    </span>
    {accumulated.light && <span className={`rounded-full px-3 py-1 text-sm font-medium ${LIGHTS[accumulated.light].chip}`}>{LIGHTS[accumulated.light].label}</span>}
  </span>
);

export const Field = ({ label, children, className = '', hint }: { label: string; children: ReactNode; className?: string; hint?: string }) => (
  <label className={`block ${className}`}>
    <span className={qLabel}>{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
  </label>
);

export const EmptyNote = ({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700"><Icon size={22} /></span>
    <p className="text-sm font-semibold text-slate-700">{title}</p>
    {hint && <p className="max-w-md text-xs text-slate-500">{hint}</p>}
  </div>
);
