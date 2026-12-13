import { AlertTriangle, CheckCircle2, Loader2, XCircle } from 'lucide-react';
import type { DraftEvaluation } from '../../../types/vacations';

interface EvaluationBoxProps {
  evaluation: DraftEvaluation | null;
  loading: boolean;
  error: string;
}

/** Resultado de la validacion en linea: errores (impiden enviar), avisos (decide RH) y dias que descuenta. */
export const EvaluationBox = ({ evaluation, loading, error }: EvaluationBoxProps) => {
  if (loading) {
    return (
      <p className="flex items-center gap-2 text-xs text-[var(--unilabor-neutral)]">
        <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Revisando fechas…
      </p>
    );
  }
  if (error) return <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>;
  if (!evaluation) return <p className="text-xs text-[var(--unilabor-neutral)]">Elige los días en el calendario.</p>;
  const { allotment } = evaluation;
  return (
    <div className="space-y-2 text-xs">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg bg-[color-mix(in_srgb,var(--color-brand-200)_25%,transparent)] px-2 py-1.5">
          <p className="text-[10px] uppercase text-[var(--unilabor-neutral)]">Descuenta</p>
          <p className="text-base font-bold text-[var(--color-brand-700)]">{evaluation.net_days}</p>
        </div>
        <div className="rounded-lg bg-[color-mix(in_srgb,var(--color-brand-200)_25%,transparent)] px-2 py-1.5">
          <p className="text-[10px] uppercase text-[var(--unilabor-neutral)]">Cupo libre</p>
          <p className="text-base font-bold text-[var(--color-brand-700)]">{allotment.available_days}</p>
        </div>
        <div className="rounded-lg bg-[color-mix(in_srgb,var(--color-brand-200)_25%,transparent)] px-2 py-1.5">
          <p className="text-[10px] uppercase text-[var(--unilabor-neutral)]">Quedarían</p>
          <p className="text-base font-bold text-[var(--color-brand-700)]">{Math.round((allotment.available_days - evaluation.net_days) * 10) / 10}</p>
        </div>
      </div>
      {evaluation.errors.map((message) => (
        <p key={message} className="flex items-start gap-1.5 rounded-lg bg-rose-50 px-2 py-1.5 text-rose-700">
          <XCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> {message}
        </p>
      ))}
      {evaluation.warnings.map((message) => (
        <p key={message} className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-amber-800">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> {message}
        </p>
      ))}
      {evaluation.errors.length === 0 && evaluation.warnings.length === 0 ? (
        <p className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2 py-1.5 text-emerald-700">
          <CheckCircle2 size={14} aria-hidden="true" /> Las fechas cumplen las reglas.
        </p>
      ) : null}
      {evaluation.extemporaneous ? <p className="text-[11px] text-[var(--unilabor-neutral)]">Fuera de la ventana: es una solicitud extemporánea, sin preferencia por antigüedad.</p> : null}
    </div>
  );
};
