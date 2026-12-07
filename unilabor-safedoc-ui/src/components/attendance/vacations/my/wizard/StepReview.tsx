import { AlertTriangle, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { DraftEvaluation } from '../../../../../types/vacations';
import { fmtDays } from '../useCountUp';
import { chipDate } from './wizardLogic';

interface StepReviewProps {
  evaluation: DraftEvaluation | null;
  loading: boolean;
  error: string;
}

type Tone = 'error' | 'warning' | 'ok' | 'info';

const TONES: Record<Tone, { icon: typeof XCircle; className: string }> = {
  error: { icon: XCircle, className: 'bg-rose-500 text-white' },
  warning: { icon: AlertTriangle, className: 'bg-amber-100 text-amber-900' },
  ok: { icon: CheckCircle2, className: 'bg-emerald-500 text-white' },
  info: { icon: Clock, className: 'bg-slate-100 text-slate-700' },
};

/** Paso 3: resultado del motor de reglas. Los errores impiden avanzar; los avisos los decide RH. */
export const StepReview = ({ evaluation, loading, error }: StepReviewProps) => {
  const reduce = useReducedMotion() ?? false;
  if (loading || (!evaluation && !error)) {
    return (
      <p className="flex items-center justify-center gap-2 py-10 text-sm font-semibold text-amber-600">
        <Loader2 size={20} className="animate-spin" aria-hidden="true" /> Revisando fechas…
      </p>
    );
  }
  if (error || !evaluation) return <p className="rounded-2xl bg-rose-500 px-4 py-3 text-sm font-semibold text-white">{error}</p>;

  const left = evaluation.allotment.available_days - evaluation.net_days;
  const items: Array<{ tone: Tone; text: string }> = [
    ...evaluation.errors.map((text) => ({ tone: 'error' as const, text })),
    ...evaluation.warnings.map((text) => ({ tone: 'warning' as const, text })),
    ...(evaluation.errors.length === 0 && evaluation.warnings.length === 0 ? [{ tone: 'ok' as const, text: 'Las fechas cumplen las reglas.' }] : []),
    ...(evaluation.extemporaneous ? [{ tone: 'info' as const, text: 'Fuera de la ventana: es una solicitud extemporánea, sin preferencia por antigüedad.' }] : []),
  ];
  const notes = evaluation.days.filter((day) => day.notes.length > 0);
  const stats: Array<[string, string, string]> = [
    ['Descuenta', fmtDays(evaluation.net_days), '#ec4899'],
    ['Cupo libre', fmtDays(evaluation.allotment.available_days), '#8b5cf6'],
    ['Quedarían', fmtDays(left), left < 0 ? '#e11d48' : '#10b981'],
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {stats.map(([label, value, color], index) => (
          <motion.div
            key={label}
            className="rounded-2xl px-3 py-3 text-center text-white"
            style={{ background: color }}
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.07 }}
          >
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/85">{label}</p>
            <p className="text-3xl font-black tabular-nums leading-tight">{value}</p>
          </motion.div>
        ))}
      </div>

      <ul className="space-y-2">
        {items.map(({ tone, text }, index) => {
          const { icon: Icon, className } = TONES[tone];
          return (
            <motion.li
              key={`${tone}-${text}`}
              className={`flex items-start gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold ${className}`}
              initial={reduce ? false : { opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2 + index * 0.06 }}
            >
              <Icon size={16} className="mt-px shrink-0" aria-hidden="true" /> {text}
            </motion.li>
          );
        })}
      </ul>

      {notes.length ? (
        <ul className="space-y-1 rounded-2xl bg-slate-50 px-4 py-3 text-[11px] text-slate-600">
          {notes.map((day) => (
            <li key={`${day.operation}-${day.date}`}>
              <b className="text-slate-800">{chipDate(day.date)}</b> · {day.notes.join(' · ')}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};
