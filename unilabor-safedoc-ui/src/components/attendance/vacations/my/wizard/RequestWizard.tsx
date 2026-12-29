import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Loader2, Palmtree, Send, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { submitMine } from '../../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../../api/service.parsers';
import type { GridDay, MyCalendar, MyVacationsOverview } from '../../../../../types/vacations';
import { useScrollLock } from '../../../../../hooks/useScrollLock';
import { confirmAction } from '../../../../../utils/confirm';
import { notifyError, notifySuccess, notifyWarning } from '../../../../../utils/notify';
import { toggleInSet } from '../../vacationFormat';
import { RH_COLORS } from '../vacationPalette';
import { StepConfirm } from './StepConfirm';
import { StepDays } from './StepDays';
import { StepReview } from './StepReview';
import { StepSemester } from './StepSemester';
import { StepSign } from './StepSign';
import { useDraftPreview } from './useDraftPreview';
import { WizardStepper } from './WizardStepper';
import { WizardSuccess } from './WizardSuccess';
import { WIZARD_STEPS, closedNotice, dayClickAction, furthestReachable, quotaUse, stepIssue, type MyKind, type WizardState } from './wizardLogic';

interface RequestWizardProps {
  overview: MyVacationsOverview;
  /** Periodo que habilitó RH (null si no hay ninguno). */
  semesterId: number | null;
  /** RH tiene abierta hoy la ventana de solicitud del periodo. */
  requestOpen: boolean;
  /** Calendario del periodo (null mientras carga). */
  calendar: MyCalendar | null;
  onSubmitted: () => void;
  /** Salir del asistente y volver a Mis vacaciones. */
  onClose: () => void;
}

const withoutDate = (set: Set<string>, date: string): Set<string> => {
  if (!set.has(date)) return set;
  const next = new Set(set);
  next.delete(date);
  return next;
};

const slide = {
  enter: (direction: number) => ({ x: direction * 56, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: direction * -56, opacity: 0 }),
};
const fade = { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } };

/**
 * Solicitud REH-REG-016 paso a paso: periodo (lo habilita RH) y trámite → días → revisión → motivo y firma → enviar.
 * Ocupa todo el contenedor de la página mientras está abierta.
 */
export const RequestWizard = ({ overview, semesterId, requestOpen, calendar, onSubmitted, onClose }: RequestWizardProps) => {
  const reduce = useReducedMotion() ?? false;
  const bodyRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [kind, setKind] = useState<MyKind>('request');
  const [addDays, setAddDays] = useState<Set<string>>(new Set());
  const [removeDays, setRemoveDays] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ folio: string; days: number } | null>(null);

  const addList = useMemo(() => [...addDays].sort(), [addDays]);
  const removeList = useMemo(() => [...removeDays].sort(), [removeDays]);
  const chosen = addList.length + removeList.length;
  const preview = useDraftPreview(kind, addList, removeList);

  const kinds = useMemo<Array<[MyKind, string]>>(
    () => [['request', 'Solicitud'], overview.privileged ? ['privileged_change', 'Cambio con privilegio'] : ['force_majeure', 'Cambio por fuerza mayor']],
    [overview.privileged],
  );
  const approved = useMemo(() => new Set(calendar?.approved ?? []), [calendar]);
  const collective = useMemo(() => new Set(calendar?.collective ?? []), [calendar]);
  const pending = useMemo(() => new Set(calendar?.pending ?? []), [calendar]);
  const dailyLimit = useMemo(() => {
    const limit = calendar?.daily_limit;
    return { max: limit?.max ?? 0, action: limit?.action ?? ('block' as const), full: new Set(limit?.full_days ?? []), requested: new Set(limit?.requested_days ?? []) };
  }, [calendar]);
  const restDays = useMemo(() => new Set(calendar?.rest_days ?? []), [calendar]);
  const current = overview.semesters.find((item) => item.semester.id === semesterId);
  const quota = quotaUse(kind, current?.allotment ?? null, addList, removeList, restDays);

  const state: WizardState = {
    semesterId,
    requestOpen,
    privileged: overview.privileged,
    closedNotice: current ? closedNotice(current.semester, overview.today) : '',
    kind,
    chosen,
    quota,
    previewLoading: preview.loading,
    previewError: preview.error,
    evaluation: preview.evaluation,
    reason,
    signature,
  };
  const reachable = furthestReachable(WIZARD_STEPS.length - 1, state);
  const issue = stepIssue(WIZARD_STEPS[step]!.id, state);
  const isLast = step === WIZARD_STEPS.length - 1;

  const clearDays = () => {
    setAddDays(new Set());
    setRemoveDays(new Set());
  };

  const goTo = (target: number) => {
    setDirection(target > step ? 1 : -1);
    setStep(target);
    bodyRef.current?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  };

  const onDayClick = (date: string, day: GridDay) => {
    const action = dayClickAction(date, day, { kind, privileged: overview.privileged, approved, collective, pending, dailyLimit, selected: addDays, quota });
    if (action.type === 'error') notifyError(action.message);
    else if (action.type === 'toggleAdd') {
      if (action.warning) notifyWarning(action.warning);
      setAddDays((set) => toggleInSet(set, date));
    }
    else if (action.type === 'toggleRemove') setRemoveDays((set) => toggleInSet(set, date));
  };

  const send = async () => {
    if (!signature) return;
    setSending(true);
    try {
      const result = await submitMine({ kind, add_days: addList, remove_days: removeList, reason: reason.trim() || undefined, signature });
      notifySuccess(`Enviada a Recursos Humanos con folio ${result.folio}.`);
      result.warnings.forEach((warning) => notifyWarning(warning));
      setSent({ folio: result.folio, days: chosen });
      onSubmitted();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo enviar tu solicitud.'));
    } finally {
      setSending(false);
    }
  };

  const restart = () => {
    clearDays();
    setReason('');
    setSignature(null);
    setSent(null);
    setDirection(-1);
    setStep(0);
  };

  /** Salir: si ya hay días, firma o motivo sin enviar, se confirma antes de perderlos. */
  const confirming = useRef(false);
  const close = async () => {
    if (confirming.current) return;
    const dirty = !sent && (chosen > 0 || Boolean(signature) || reason.trim().length > 0);
    if (dirty) {
      confirming.current = true;
      const leave = await confirmAction('Salir de la solicitud', 'Se perderán los días elegidos y la firma. No se envía nada a RH.', 'Salir');
      // Se libera en la siguiente vuelta: el mismo Escape que cerró la
      // confirmación no debe volver a abrirla.
      window.setTimeout(() => {
        confirming.current = false;
      }, 0);
      if (!leave) return;
    }
    onClose();
  };

  useScrollLock(true);
  // Escape cierra igual que la X (con confirmación si hay algo sin enviar);
  // con la confirmación abierta, Escape solo la cancela a ella.
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || confirming.current || sending) return;
      event.preventDefault();
      void closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sending]);

  const stepId = WIZARD_STEPS[step]!.id;
  const kindLabel = kinds.find(([value]) => value === kind)?.[1] ?? 'Solicitud';
  const body = (() => {
    switch (stepId) {
      case 'semester':
        return (
          <StepSemester
            overview={overview}
            semesterId={semesterId}
            requestOpen={requestOpen}
            kind={kind}
            kinds={kinds}
            onKind={(value) => {
              if (value !== kind) clearDays();
              setKind(value);
            }}
          />
        );
      case 'days':
        return (
          <StepDays
            calendar={calendar}
            allotment={current?.allotment ?? null}
            today={overview.today}
            kind={kind}
            addDays={addDays}
            removeDays={removeDays}
            addList={addList}
            removeList={removeList}
            approved={approved}
            collective={collective}
            pending={pending}
            dailyLimit={dailyLimit}
            quota={quota}
            netDays={preview.loading || !preview.evaluation ? (chosen ? null : 0) : preview.evaluation.net_days}
            onDayClick={onDayClick}
            onUnselect={(date) => {
              setAddDays((set) => withoutDate(set, date));
              setRemoveDays((set) => withoutDate(set, date));
            }}
            onClear={clearDays}
          />
        );
      case 'review':
        return <StepReview evaluation={preview.evaluation} loading={preview.loading} error={preview.error} />;
      case 'sign':
        return <StepSign kind={kind} reason={reason} onReason={setReason} signature={signature} onSignature={setSignature} />;
      case 'confirm':
        return preview.evaluation && signature ? (
          <StepConfirm
            kindLabel={kindLabel}
            semesterLabel={current?.semester.label ?? ''}
            addList={addList}
            removeList={removeList}
            evaluation={preview.evaluation}
            reason={reason}
            signature={signature}
          />
        ) : null;
    }
  })();

  const variants = reduce ? fade : slide;
  const tint = WIZARD_STEPS[step]!.color;

  return createPortal(
    <motion.div
      className="fixed inset-0 z-[60] flex items-stretch justify-center bg-slate-900/55 backdrop-blur-sm sm:items-center sm:p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduce ? 0.1 : 0.2 }}
    >
    <motion.section
      role="dialog"
      aria-modal="true"
      className="flex h-[100dvh] w-full max-w-5xl flex-col overflow-hidden bg-white shadow-2xl sm:h-[min(94dvh,960px)] sm:rounded-3xl"
      aria-labelledby="myv-wizard-title"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reduce ? 0.12 : 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      <header className="relative shrink-0 overflow-hidden px-5 py-4 text-white sm:px-6" style={{ background: RH_COLORS[0] }}>
        <span className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full" style={{ background: RH_COLORS[1] }} aria-hidden="true" />
        <span className="pointer-events-none absolute -bottom-12 right-20 h-20 w-20 rounded-full bg-pink-400/60" aria-hidden="true" />
        <div className="relative flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/20" aria-hidden="true">
            <Palmtree size={20} />
          </span>
          <div>
            <h2 id="myv-wizard-title" className="text-base font-black leading-tight sm:text-lg">
              Solicitar vacaciones
            </h2>
            <p className="text-[11px] font-semibold text-white/85">{sent ? 'Listo' : `Paso ${step + 1} de ${WIZARD_STEPS.length} · ${kindLabel}`}</p>
          </div>
          <button
            type="button"
            onClick={() => void close()}
            disabled={sending}
            title="Salir a Mis vacaciones"
            aria-label="Salir a Mis vacaciones"
            className="ml-auto inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 transition hover:bg-white/30 disabled:opacity-50"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
      </header>

      {sent ? (
        <div className="flex flex-1 items-center justify-center overflow-y-auto">
          <WizardSuccess folio={sent.folio} days={sent.days} onRestart={restart} onClose={onClose} />
        </div>
      ) : (
        <>
          <div className="shrink-0 px-4 pb-2 pt-5 sm:px-6">
            <WizardStepper current={step} reachable={reachable} onJump={goTo} />
          </div>
          <div ref={bodyRef} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6">
            <AnimatePresence mode="wait" custom={direction} initial={false}>
              <motion.div
                key={stepId}
                custom={direction}
                variants={variants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: reduce ? 0.12 : 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                {body}
              </motion.div>
            </AnimatePresence>
          </div>
          <footer className="flex shrink-0 items-center gap-2 border-t border-slate-100 bg-white px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={() => goTo(step - 1)}
              disabled={step === 0 || sending}
              title="Atrás"
              aria-label="Atrás"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 transition hover:bg-slate-200 disabled:opacity-0"
            >
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <p className="min-w-0 flex-1 truncate text-center text-[11px] font-semibold text-slate-500" aria-live="polite">
              {issue ?? ''}
            </p>
            <motion.button
              type="button"
              onClick={() => (isLast ? void send() : goTo(step + 1))}
              disabled={Boolean(issue) || sending}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-2xl px-5 text-sm font-bold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
              animate={{ backgroundColor: tint }}
              whileTap={reduce ? undefined : { scale: 0.96 }}
            >
              {isLast ? (
                <>
                  {sending ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Send size={18} aria-hidden="true" />}
                  Enviar{chosen ? ` · ${chosen}` : ''}
                </>
              ) : (
                <>
                  Siguiente <ArrowRight size={18} aria-hidden="true" />
                </>
              )}
            </motion.button>
          </footer>
        </>
      )}
    </motion.section>
    </motion.div>,
    document.body,
  );
};
