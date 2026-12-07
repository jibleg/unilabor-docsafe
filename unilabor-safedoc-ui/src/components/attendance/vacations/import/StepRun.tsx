import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Rocket, RotateCcw, Users, XCircle } from 'lucide-react';
import type { VacationImportResult } from '../../../../types/vacationImport';
import { ATTENDANCE, attendanceGradient, fmtDays, gradientButtonClass } from './importUi';

export type RunState = { status: 'idle' } | { status: 'running' } | { status: 'done'; result: VacationImportResult } | { status: 'failed'; message: string };

interface StepRunProps {
  state: RunState;
  count: number;
  needsCalc: boolean;
  onRun: () => void;
  onRestart: () => void;
  onSeeEmployees: () => void;
}

/** Etapas que se muestran mientras el servidor importa (todo ocurre en una sola transaccion). */
const stagesFor = (needsCalc: boolean): string[] => [
  'Validando colaboradores',
  ...(needsCalc ? ['Calculando vacaciones del año'] : []),
  'Fijando Ene–Jun',
  'Fijando Jul–Dic',
  'Registrando la importación',
];

/** Paso 5: boton de importar, progreso animado y resultado. */
export const StepRun = ({ state, count, needsCalc, onRun, onRestart, onSeeEmployees }: StepRunProps) => {
  const reduce = useReducedMotion();
  const [ticks, setTicks] = useState(0);
  const stages = stagesFor(needsCalc);

  useEffect(() => {
    if (state.status !== 'running') return undefined;
    const timer = window.setInterval(() => setTicks((value) => value + 1), 110);
    return () => window.clearInterval(timer);
  }, [state.status]);

  // Avanza hacia el 92 % mientras espera la respuesta; al terminar salta a 100 %.
  const progress = 92 - 88 * 0.93 ** ticks;
  const start = () => {
    setTicks(0);
    onRun();
  };
  const shown = state.status === 'done' ? 100 : state.status === 'running' ? progress : 0;
  const stage = stages[Math.min(stages.length - 1, Math.floor((shown / 100) * stages.length))];

  return (
    <div className="flex min-h-[20rem] flex-col items-center justify-center gap-6 py-6 text-center">
      <AnimatePresence mode="wait">
        {state.status === 'idle' ? (
          <motion.div key="idle" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-4">
            <p className="max-w-md text-sm text-[var(--unilabor-neutral)]">
              Se fijarán los días de <b className="text-[var(--unilabor-ink)]">{count}</b> colaborador(es) en una sola operación: si algo falla, no se importa nada.
            </p>
            <motion.button
              type="button"
              onClick={start}
              className={`${gradientButtonClass} px-8 py-3 text-base`}
              style={{ background: attendanceGradient, boxShadow: `0 12px 30px ${ATTENDANCE.glow}` }}
              whileHover={reduce ? undefined : { scale: 1.04 }}
              whileTap={reduce ? undefined : { scale: 0.97 }}
            >
              <Rocket size={18} aria-hidden="true" /> Importar vacaciones
            </motion.button>
          </motion.div>
        ) : null}

        {state.status === 'running' || state.status === 'done' ? (
          <motion.div key="progress" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="w-full max-w-xl space-y-3">
            {state.status === 'done' ? (
              <motion.div initial={reduce ? false : { scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 14 }} className="mx-auto w-fit">
                <CheckCircle2 size={64} className="text-emerald-500" aria-hidden="true" />
              </motion.div>
            ) : null}
            <div className="h-4 w-full overflow-hidden rounded-full bg-pink-100" role="progressbar" aria-valuenow={Math.round(shown)} aria-valuemin={0} aria-valuemax={100}>
              <motion.div
                className="relative h-full rounded-full"
                style={{ background: state.status === 'done' ? 'linear-gradient(90deg,#10b981,#059669)' : attendanceGradient }}
                animate={{ width: `${shown}%` }}
                transition={{ ease: 'easeOut', duration: 0.3 }}
              >
                {state.status === 'running' && !reduce ? (
                  <motion.span
                    className="absolute inset-0 bg-[linear-gradient(110deg,transparent_25%,rgba(255,255,255,0.55)_50%,transparent_75%)]"
                    animate={{ x: ['-100%', '100%'] }}
                    transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
                  />
                ) : null}
              </motion.div>
            </div>
            <p className="text-sm font-semibold text-[var(--unilabor-ink)]">
              {state.status === 'done' ? '¡Importación terminada!' : `${stage}… ${Math.round(shown)} %`}
            </p>
            {state.status === 'done' ? (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="space-y-4">
                <div className="grid grid-cols-3 gap-2 text-white">
                  <div className="rounded-xl p-3" style={{ background: '#be185d' }}><p className="text-2xl font-black">{state.result.imported}</p><p className="text-[11px] font-bold uppercase">Colaboradores</p></div>
                  <div className="rounded-xl p-3" style={{ background: '#1e73b4' }}><p className="text-2xl font-black">{fmtDays(state.result.total_h1)}</p><p className="text-[11px] font-bold uppercase">Ene–Jun</p></div>
                  <div className="rounded-xl p-3" style={{ background: '#7c3aed' }}><p className="text-2xl font-black">{fmtDays(state.result.total_h2)}</p><p className="text-[11px] font-bold uppercase">Jul–Dic</p></div>
                </div>
                <p className="text-xs text-[var(--unilabor-neutral)]">
                  Importación #{state.result.import_id}
                  {state.result.calculated ? ' · se calcularon las vacaciones del año' : ''}
                  {state.result.special ? ` · ${state.result.special} con criterio especial` : ''}
                  {state.result.excluded ? ` · ${state.result.excluded} excluida(s)` : ''}
                </p>
                <div className="flex justify-center gap-2">
                  <button type="button" onClick={onSeeEmployees} className={gradientButtonClass} style={{ background: attendanceGradient }}>
                    <Users size={15} aria-hidden="true" /> Ver colaboradores
                  </button>
                  <button type="button" onClick={onRestart} className="inline-flex items-center gap-1.5 rounded-xl border border-pink-200 bg-white px-4 py-2 text-sm font-semibold text-pink-700 hover:bg-pink-50">
                    <RotateCcw size={15} aria-hidden="true" /> Otra importación
                  </button>
                </div>
              </motion.div>
            ) : null}
          </motion.div>
        ) : null}

        {state.status === 'failed' ? (
          <motion.div key="failed" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: [0, -6, 6, -3, 0] }} className="flex max-w-lg flex-col items-center gap-3">
            <XCircle size={56} className="text-rose-500" aria-hidden="true" />
            <p className="text-sm font-semibold text-rose-700">{state.message}</p>
            <p className="text-xs text-[var(--unilabor-neutral)]">No se importó nada.</p>
            <button type="button" onClick={start} className={gradientButtonClass} style={{ background: attendanceGradient }}>
              <RotateCcw size={15} aria-hidden="true" /> Reintentar
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};
