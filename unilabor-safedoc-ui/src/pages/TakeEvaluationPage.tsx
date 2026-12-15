import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Loader2,
  Send,
  Timer,
} from 'lucide-react';
import {
  getApiErrorMessage,
  getEmployeeDocumentUrl,
  startMyEvaluation,
  submitMyEvaluation,
  type SubmitAnswerPayload,
} from '../api/service';
import { API_BASE_URL } from '../api/axios';
import { PdfSafeViewer } from '../components/PdfSafeViewerSafe';
import type {
  EvaluationSourceDocument,
  EvaluationSubmitResult,
  EvaluationTakingQuestion,
  EvaluationTakingView,
} from '../types/models';
import { notifyError } from '../utils/notify';
import { usePendingEvaluationsStore } from '../store/usePendingEvaluationsStore';

type AnswerState = Record<number, { selected: number[]; text: string }>;

interface CongratsMessage {
  emoji: string;
  title: string;
  subtitle: string;
}

const buildResultMessage = (result: EvaluationSubmitResult): CongratsMessage => {
  if (result.requires_manual_grading || result.status === 'grading') {
    return {
      emoji: '📝',
      title: 'Evaluación enviada',
      subtitle: 'Tu evaluación incluye preguntas abiertas y será revisada por RH. Te avisaremos el resultado.',
    };
  }
  if (result.passed) {
    const pct = result.percentage ?? 0;
    if (pct >= 100) {
      return { emoji: '🏆', title: '¡Perfecto!', subtitle: 'Dominas el tema por completo. ¡Felicidades!' };
    }
    if (pct >= 90) {
      return { emoji: '🎉', title: '¡Excelente trabajo!', subtitle: 'Un resultado sobresaliente. ¡Felicidades!' };
    }
    return { emoji: '✅', title: '¡Felicidades, acreditaste!', subtitle: 'Alcanzaste la calificación requerida.' };
  }
  return {
    emoji: '💪',
    title: 'No alcanzaste el mínimo esta vez',
    subtitle: 'No te preocupes: RH fue notificado y te contactará para recapacitación.',
  };
};

const cardClass =
  'rounded-2xl border border-[rgba(15,23,42,0.1)] bg-white/92 p-5 shadow-[0_10px_28px_rgba(15,23,42,0.06)] md:p-7';

/**
 * Muchos títulos del SGC ya empiezan con el código ("SGC-PRC-001 Procedimiento…");
 * como el badge muestra el código aparte, se evita repetirlo en el nombre.
 */
const sourceDocumentName = (doc: EvaluationSourceDocument): string => {
  if (!doc.code) {
    return doc.title;
  }
  const trimmed = doc.title.trim();
  if (trimmed.toUpperCase().startsWith(doc.code.toUpperCase())) {
    const rest = trimmed.slice(doc.code.length).replace(/^[\s\-–·:]+/, '');
    return rest || trimmed;
  }
  return trimmed;
};

const formatRemaining = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mmss = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return hours > 0 ? `${hours}:${mmss}` : mmss;
};

export const TakeEvaluationPage = () => {
  const { id } = useParams();
  const assignmentId = Number(id);
  const navigate = useNavigate();
  const refreshPendingEvaluations = usePendingEvaluationsStore((state) => state.refresh);

  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<EvaluationTakingView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<AnswerState>({});
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<EvaluationSubmitResult | null>(null);
  // Evaluación guiada: documento de apoyo abierto en el visor protegido
  // (solo lectura en línea; el cronómetro sigue corriendo mientras se consulta).
  const [openSourceDocument, setOpenSourceDocument] = useState<EvaluationSourceDocument | null>(null);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const started = await startMyEvaluation(assignmentId);
        if (active) {
          setView(started);
        }
      } catch (error) {
        if (active) {
          setLoadError(getApiErrorMessage(error, 'No se pudo abrir la evaluación.'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    if (Number.isFinite(assignmentId) && assignmentId > 0) {
      void run();
    } else {
      setLoadError('Evaluación inválida.');
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [assignmentId]);

  const questions = useMemo(() => view?.questions ?? [], [view]);
  const total = questions.length;
  const current = questions[index];

  const getAnswer = useCallback(
    (questionId: number) => answers[questionId] ?? { selected: [], text: '' },
    [answers],
  );

  const setSelected = (question: EvaluationTakingQuestion, optionId: number) => {
    setAnswers((current) => {
      const prev = current[question.id] ?? { selected: [], text: '' };
      let selected: number[];
      if (question.type === 'multiple') {
        selected = prev.selected.includes(optionId)
          ? prev.selected.filter((id) => id !== optionId)
          : [...prev.selected, optionId];
      } else {
        selected = [optionId];
      }
      return { ...current, [question.id]: { ...prev, selected } };
    });
  };

  const setText = (questionId: number, text: string) => {
    setAnswers((current) => {
      const prev = current[questionId] ?? { selected: [], text: '' };
      return { ...current, [questionId]: { ...prev, text } };
    });
  };

  const answeredCount = useMemo(
    () =>
      questions.filter((question) => {
        const answer = answers[question.id];
        if (!answer) return false;
        return question.type === 'open' ? answer.text.trim().length > 0 : answer.selected.length > 0;
      }).length,
    [questions, answers],
  );

  const goTo = (next: number) => {
    setDirection(next > index ? 1 : -1);
    setIndex(Math.max(0, Math.min(total - 1, next)));
  };

  const openCertificate = async (documentId: number) => {
    try {
      const url = await getEmployeeDocumentUrl(documentId);
      window.open(url, '_blank', 'noopener');
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo abrir la constancia.'));
    }
  };

  const handleSubmit = useCallback(async () => {
    setSubmitting(true);
    try {
      const payload: SubmitAnswerPayload[] = questions.map((question) => {
        const answer = getAnswer(question.id);
        return question.type === 'open'
          ? { question_id: question.id, text_answer: answer.text }
          : { question_id: question.id, selected_option_ids: answer.selected };
      });
      const submitResult = await submitMyEvaluation(assignmentId, payload);
      setResult(submitResult);
      // Actualiza el conteo de pendientes (badge + banner) sin esperar a navegar.
      void refreshPendingEvaluations();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo enviar la evaluación.'));
    } finally {
      setSubmitting(false);
    }
  }, [questions, getAnswer, assignmentId, refreshPendingEvaluations]);

  // --- Cronómetro del intento (si la plantilla define duración límite) ---
  const attemptDeadlineMs = view?.assignment.attempt_deadline_at
    ? new Date(view.assignment.attempt_deadline_at).getTime()
    : null;
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const autoSubmittedRef = useRef(false);
  // Solo se auto-envía si el cronómetro corrió en esta sesión: si la evaluación
  // se abre con el tiempo ya agotado no hay nada capturado que enviar.
  const hadTimeRef = useRef(false);

  useEffect(() => {
    if (!attemptDeadlineMs || result) {
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, attemptDeadlineMs - Date.now());
      if (remaining > 0) {
        hadTimeRef.current = true;
      }
      setRemainingMs(remaining);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [attemptDeadlineMs, result]);

  useEffect(() => {
    // Al agotarse el tiempo se envían las respuestas capturadas hasta ese
    // momento (el backend concede 30s de gracia por latencia).
    if (remainingMs === 0 && !result && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      if (!hadTimeRef.current) {
        setLoadError(
          'El tiempo límite de este intento ya se había agotado. Contacta a RH si necesitas una nueva oportunidad.',
        );
        return;
      }
      notifyError('Se agotó el tiempo del intento: se enviaron tus respuestas capturadas.');
      void handleSubmit();
    }
  }, [remainingMs, result, handleSubmit]);

  // --- Estados de carga / error ---
  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-[var(--unilabor-neutral)]">
        <Loader2 className="mr-2 animate-spin" size={18} /> Abriendo tu evaluación...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl">
        <div className={cardClass}>
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-600">
              <AlertTriangle size={26} />
            </span>
            <h1 className="text-xl font-bold text-[var(--color-brand-700)]">No se puede abrir la evaluación</h1>
            <p className="text-sm text-[var(--unilabor-neutral)]">{loadError}</p>
            <button
              type="button"
              onClick={() => navigate('/rh/my-evaluations')}
              className="mt-2 inline-flex items-center gap-2 rounded-xl border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_40%,transparent)] px-4 py-2 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-300)_30%,transparent)]"
            >
              <ArrowLeft size={15} /> Volver a mis evaluaciones
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- Pantalla de resultados ---
  if (result) {
    const message = buildResultMessage(result);
    const celebratory = result.passed && !result.requires_manual_grading;
    return (
      <div className="mx-auto max-w-xl">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className={cardClass}
        >
          <div className="flex flex-col items-center gap-4 text-center">
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1, rotate: celebratory ? [0, -12, 12, 0] : 0 }}
              transition={{ delay: 0.15, type: 'spring', stiffness: 200, damping: 12 }}
              className="text-6xl"
              role="img"
              aria-label="resultado"
            >
              {message.emoji}
            </motion.span>
            <h1 className="text-2xl font-bold text-[var(--color-brand-700)]">{message.title}</h1>
            {result.percentage !== null && (
              <div className="text-5xl font-black text-[var(--color-brand-700)]">{result.percentage}%</div>
            )}
            <p className="max-w-sm text-sm text-[var(--unilabor-neutral)]">{message.subtitle}</p>

            {celebratory && result.certificate_document_id ? (
              <button
                type="button"
                onClick={() => void openCertificate(result.certificate_document_id!)}
                className="mt-1 inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-100"
              >
                <Award size={16} /> Ver mi constancia
              </button>
            ) : celebratory ? (
              <div className="mt-1 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                <CheckCircle2 size={15} /> Tu constancia se archivará en tus constancias en breve.
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => navigate('/rh/my-evaluations')}
              className="mt-3 inline-flex items-center gap-2 rounded-xl border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_40%,transparent)] px-4 py-2 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-300)_30%,transparent)]"
            >
              <ArrowLeft size={15} /> Volver a mis evaluaciones
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="mx-auto max-w-xl">
        <div className={cardClass}>
          <p className="text-center text-sm text-[var(--unilabor-neutral)]">Esta evaluación no tiene preguntas.</p>
        </div>
      </div>
    );
  }

  const answer = getAnswer(current.id);
  const isLast = index === total - 1;
  const progress = Math.round(((index + 1) / total) * 100);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--color-brand-500)]">
            {view?.assignment.course_title}
          </p>
          {remainingMs !== null ? (
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold tabular-nums ${
                remainingMs <= 60_000
                  ? 'bg-rose-50 text-rose-600'
                  : 'bg-[color-mix(in_srgb,var(--color-brand-200)_40%,transparent)] text-[var(--color-brand-700)]'
              }`}
              title="Tiempo restante del intento"
            >
              <Timer size={14} />
              {formatRemaining(remainingMs)}
            </span>
          ) : null}
        </div>
        <h1 className="mt-1 text-xl font-bold text-[var(--color-brand-700)]">
          {view?.assignment.template_title}
        </h1>
        {view?.assignment.instructions && (
          <p className="mt-1 text-sm text-[var(--unilabor-neutral)]">{view.assignment.instructions}</p>
        )}
      </div>

      {/* Barra de progreso */}
      <div>
        <div className="mb-1 flex items-center justify-between text-xs text-[var(--unilabor-neutral)]">
          <span>
            Pregunta {index + 1} de {total}
          </span>
          <span>{answeredCount} respondida(s)</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-[rgba(15,23,42,0.08)]">
          <motion.div
            className="h-full rounded-full bg-[var(--color-brand-500)]"
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.3 }}
          />
        </div>
      </div>

      {/* Tarjeta de pregunta con transicion */}
      <div className="relative overflow-hidden">
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={current.id}
            custom={direction}
            initial={{ opacity: 0, x: direction * 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -40 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className={cardClass}
          >
            {current.source_document && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                  Documento de apoyo
                </span>
                <button
                  type="button"
                  onClick={() => setOpenSourceDocument(current.source_document)}
                  title="Abrir el documento en el visor seguro"
                  className="inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--color-brand-300)] bg-[var(--color-brand-500)] py-1 pl-1.5 pr-3 text-left text-xs font-semibold text-white shadow-[0_4px_12px_rgba(15,23,42,0.18)] transition hover:bg-[var(--color-brand-700)] focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_50%,transparent)]"
                >
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/20">
                    <BookOpen size={13} />
                  </span>
                  {current.source_document.code && (
                    <span className="shrink-0 rounded-md bg-white/22 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide">
                      {current.source_document.code}
                    </span>
                  )}
                  <span className="truncate">{sourceDocumentName(current.source_document)}</span>
                </button>
              </div>
            )}
            <p className="mb-4 text-base font-semibold text-[var(--unilabor-ink)]">{current.text}</p>

            {current.type === 'open' ? (
              <textarea
                value={answer.text}
                onChange={(event) => setText(current.id, event.target.value)}
                rows={5}
                placeholder="Escribe tu respuesta..."
                className="w-full rounded-xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-3 py-2.5 text-sm outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
              />
            ) : (
              <div className="space-y-2">
                {current.options.map((option) => {
                  const selected = answer.selected.includes(option.id);
                  return (
                    <motion.button
                      key={option.id}
                      type="button"
                      {...(current.type === 'multiple' ? { role: 'switch', 'aria-checked': selected } : {})}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => setSelected(current, option.id)}
                      className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                        selected
                          ? 'border-[var(--color-brand-400)] bg-[color-mix(in_srgb,var(--color-brand-300)_18%,transparent)] text-[var(--color-brand-700)]'
                          : 'border-[rgba(15,23,42,0.12)] bg-white/80 text-[var(--unilabor-ink)] hover:bg-[color-mix(in_srgb,var(--color-brand-200)_18%,transparent)]'
                      }`}
                    >
                      {current.type === 'multiple' ? (
                        <span aria-hidden="true" className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full ${selected ? 'bg-[var(--color-brand-500)]' : 'bg-slate-300'}`}>
                          <span className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${selected ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
                        </span>
                      ) : (
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] ${selected ? 'border-[var(--color-brand-500)] bg-[var(--color-brand-500)] text-white' : 'border-[rgba(15,23,42,0.25)]'}`}
                        >
                          {selected ? '✓' : ''}
                        </span>
                      )}
                      {option.text}
                    </motion.button>
                  );
                })}
                {current.type === 'multiple' && (
                  <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-700 ring-1 ring-amber-300">
                    <CheckCircle2 size={12} />
                    Puedes seleccionar varias opciones
                  </span>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Navegacion */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          className="inline-flex items-center gap-2 rounded-xl border border-[rgba(15,23,42,0.12)] px-4 py-2 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] disabled:opacity-40"
        >
          <ArrowLeft size={15} /> Anterior
        </button>

        {isLast ? (
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl border border-[rgba(15,23,42,0.14)] bg-[var(--color-brand-500)] px-5 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            Enviar evaluación
          </button>
        ) : (
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            className="inline-flex items-center gap-2 rounded-xl border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_40%,transparent)] px-4 py-2 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-300)_30%,transparent)]"
          >
            Siguiente <ArrowRight size={15} />
          </button>
        )}
      </div>

      {/* Evaluación guiada: visor protegido del documento de apoyo */}
      {openSourceDocument && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[rgba(11,34,53,0.28)] p-4 backdrop-blur-sm">
          <div className="my-auto w-full max-w-5xl overflow-hidden rounded-3xl border border-[rgba(15,23,42,0.08)] bg-white/95 shadow-2xl shadow-[rgba(15,23,42,0.16)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(15,23,42,0.08)] bg-white/96 px-4 py-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--color-brand-500)]">
                  Documento de apoyo
                </p>
                <div className="truncate text-sm font-bold text-[var(--color-brand-700)]">
                  {openSourceDocument.code ? `${openSourceDocument.code} · ` : ''}
                  {sourceDocumentName(openSourceDocument)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {remainingMs !== null ? (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                      remainingMs <= 60_000
                        ? 'bg-rose-50 text-rose-600'
                        : 'bg-[color-mix(in_srgb,var(--color-brand-200)_40%,transparent)] text-[var(--color-brand-700)]'
                    }`}
                    title="Tiempo restante del intento"
                  >
                    <Timer size={13} />
                    {formatRemaining(remainingMs)}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => setOpenSourceDocument(null)}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-[var(--unilabor-neutral)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] hover:text-[var(--color-brand-700)]"
                >
                  <ArrowLeft size={15} />
                  Volver a la pregunta
                </button>
              </div>
            </div>
            <PdfSafeViewer
              key={openSourceDocument.id}
              fileUrl={`${API_BASE_URL}/rh/me/evaluations/${assignmentId}/source-documents/${openSourceDocument.id}/view`}
            />
          </div>
        </div>
      )}
    </div>
  );
};
