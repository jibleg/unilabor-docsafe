import { useState } from 'react';
import { CheckCircle2, Loader2, StepForward, X, XCircle } from 'lucide-react';
import { executeInductionTransition } from '../../../api/service.api-rh-induction-dashboard';
import { getApiErrorMessage } from '../../../api/service.parsers';
import type { InductionTransitionResult, InductionTransitionTarget } from '../../../types/models';
import { TRANSITION_TARGET_META, todayIsoDate } from '../../../utils/inductionDashboard';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { SearchableSelect } from '../../SearchableSelect';
import { useEmployeeOptions } from '../supervision/useEmployeeOptions';
import { DateField } from '../../DateField';

export interface TransitionCandidateRef {
  employee_id: number;
  employee_name: string;
  position_code: string | null;
}

interface InductionTransitionModalProps {
  target: InductionTransitionTarget;
  candidates: TransitionCandidateRef[];
  onClose: () => void;
  /** Se llama al terminar (haya o no fallidos) para refrescar el tablero. */
  onDone: () => void;
}

const TARGET_EXPLANATION: Record<InductionTransitionTarget, string> = {
  5: 'Quedan inscritos en la Fase 5 con una inscripción por cada puesto, uno tras otro: inicia el primero (lecturas y plazo) y, al acreditar su cuestionario, se abre el siguiente sin descanso. Pasan a la Fase 6 solo con TODOS sus puestos acreditados.',
  6: 'Quedan inscritos en la Fase 6 (práctica supervisada, sin lectura) por cada puesto, en el orden de la Fase 5: RH captura la práctica del puesto en curso y al acreditarla se abre la del siguiente.',
  7: 'Normalmente esta evaluación se abre sola al acreditar la Fase 6 de todos los puestos; aquí abres las que el sistema no pudo abrir. Se abre en borrador la evaluación de competencia inicial (REH-REG-003) del siguiente puesto de su ruta, con sus competencias precargadas. Al autorizarla, se abre sola la del siguiente puesto.',
};

/** Regla de la Fase 7: el evaluador no puede ser quien supervisó la Fase 6 de ese puesto. */
const EVALUATOR_RULE_ERROR = 'RH_COMP_EVAL_EVALUATOR_IS_PHASE6_SUPERVISOR';

/**
 * Confirmación del avance de fase desde la bandeja (o desde la fila de una
 * fase). El servidor revalida a cada colaborador: solo mueve a los LISTOS y
 * devuelve el motivo de los que no; el resultado se muestra uno por uno.
 */
export const InductionTransitionModal = ({ target, candidates, onClose, onDone }: InductionTransitionModalProps) => {
  const [evaluatorId, setEvaluatorId] = useState('');
  const [evaluationDate, setEvaluationDate] = useState(todayIsoDate());
  const [saving, setSaving] = useState(false);
  const [results, setResults] = useState<InductionTransitionResult[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; current: string } | null>(null);
  const meta = TRANSITION_TARGET_META[target];
  const needsEvaluator = target === 7;
  // Evaluador: colaborador activo elegido de la lista (se envía su id); nunca uno de los evaluados.
  // Sin elegir, el servidor propone al coordinador del área de cada puesto.
  const employeeOptions = useEmployeeOptions();
  const evaluatorOptions = employeeOptions.filter((option) => !candidates.some((candidate) => String(candidate.employee_id) === option.value));

  // Uno por uno: cada inscripcion de Fase 5 asigna todos los documentos del
  // puesto (hasta ~250) y puede tardar minutos; en un solo request el proxy
  // cortaba la peticion (504) a mitad del lote.
  const handleConfirm = async () => {
    setSaving(true);
    const collected: InductionTransitionResult[] = [];
    try {
      for (const [index, candidate] of candidates.entries()) {
        setProgress({ done: index, current: candidate.employee_name });
        try {
          const response = await executeInductionTransition({
            target,
            employee_ids: [candidate.employee_id],
            ...(needsEvaluator ? { ...(evaluatorId ? { evaluator_employee_id: Number(evaluatorId) } : {}), evaluation_date: evaluationDate } : {}),
          });
          collected.push(...response.results);
        } catch (error) {
          collected.push({
            employee_id: candidate.employee_id,
            employee_name: candidate.employee_name,
            ok: false,
            created_id: null,
            previous_enrollment_id: null,
            message: getApiErrorMessage(error, 'No se pudo completar el avance.'),
          });
        }
        setResults([...collected]);
      }
      const okCount = collected.filter((result) => result.ok).length;
      const summary = `${okCount} de ${candidates.length} colaborador(es) avanzados.`;
      if (okCount > 0) notifySuccess(summary);
      else notifyError(summary);
      const ruleError = collected.find((result) => result.error_code === EVALUATOR_RULE_ERROR);
      if (ruleError) notifyError(ruleError.message);
      onDone();
    } finally {
      setProgress(null);
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(11,34,53,0.28)] p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.12)] bg-white/96 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[rgba(15,23,42,0.08)] px-5 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--color-brand-500)]">{meta.label}</p>
            <h2 className="mt-1 text-lg font-bold text-[var(--color-brand-700)]">{meta.action}</h2>
            <p className="text-sm text-[var(--unilabor-ink)]">{candidates.length} colaborador(es)</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg p-1 text-[var(--unilabor-neutral)] hover:bg-slate-100 disabled:opacity-40" aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-sm text-[var(--unilabor-ink)]">
          {progress ? (
            <p className="flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800">
              <Loader2 size={14} className="animate-spin" />
              Procesando {progress.done + 1} de {candidates.length}: {progress.current}. No cierres esta ventana.
            </p>
          ) : null}
          {results ? (
            <ul className="space-y-1.5">
              {results.map((result) => (
                <li
                  key={result.employee_id}
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                    result.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {result.ok ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <XCircle size={14} className="mt-0.5 shrink-0" />}
                  <span>
                    <strong>{result.employee_name}</strong>: {result.message}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <p className="text-xs leading-5 text-[var(--unilabor-neutral)]">{TARGET_EXPLANATION[target]}</p>
              {needsEvaluator ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
                  <div className="block text-xs font-semibold">
                    Evaluador (quien aplicará la evaluación)
                    <div className="mt-1 font-normal">
                      <SearchableSelect
                        value={evaluatorId}
                        options={evaluatorOptions}
                        onChange={setEvaluatorId}
                        placeholder="Coordinador del área (propuesto)"
                        emptyLabel="Coordinador del área (propuesto)"
                        searchPlaceholder="Buscar colaborador..."
                      />
                    </div>
                    <p className="mt-1 text-[11px] font-normal leading-4 text-[var(--unilabor-neutral)]">
                      Sin elegir, se propone al coordinador del área de cada puesto. No puede ser quien supervisó la Fase 6 de ese puesto.
                    </p>
                  </div>
                  <label className="block text-xs font-semibold">
                    Fecha
                    <DateField
                      value={evaluationDate}
                      onChange={(value) => setEvaluationDate(value)}
                      className="mt-1"
                      inputClassName="w-full rounded-xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-3 py-2 text-sm font-normal focus:border-[var(--color-brand-300)] focus:outline-none"
                    />
                  </label>
                </div>
              ) : null}
              <ul className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-[rgba(15,23,42,0.08)] bg-[rgba(248,250,252,0.96)] p-2 text-xs">
                {candidates.map((candidate) => (
                  <li key={candidate.employee_id} className="flex justify-between gap-2 px-1">
                    <span className="truncate">{candidate.employee_name}</span>
                    <span className="shrink-0 font-mono text-[10px] text-[var(--unilabor-neutral)]">{candidate.position_code ?? '—'}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-[rgba(15,23,42,0.08)] px-5 py-3">
          {results && !saving ? (
            <button type="button" onClick={onClose} className="rounded-xl bg-[var(--color-brand-700)] px-4 py-2 text-sm font-bold text-white hover:opacity-90">
              Cerrar
            </button>
          ) : (
            <>
              <button type="button" onClick={onClose} disabled={saving} className="rounded-xl px-3 py-2 text-sm font-semibold text-[var(--unilabor-neutral)] hover:bg-slate-100">
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:opacity-90 disabled:opacity-60"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <StepForward size={14} />}
                {meta.action}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
