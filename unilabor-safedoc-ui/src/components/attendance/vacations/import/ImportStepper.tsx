import { Check, type LucideIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { ATTENDANCE, attendanceGradient } from './importUi';

export interface WizardStep {
  label: string;
  icon: LucideIcon;
}

interface ImportStepperProps {
  steps: WizardStep[];
  current: number;
  /** Pasos a los que se puede regresar con un clic (los ya visitados). */
  canGoTo: (index: number) => boolean;
  onGo: (index: number) => void;
}

/** Barra de pasos del asistente: circulos con icono unidos por una linea de progreso animada. */
export const ImportStepper = ({ steps, current, canGoTo, onGo }: ImportStepperProps) => {
  const reduce = useReducedMotion();
  const progress = steps.length > 1 ? current / (steps.length - 1) : 0;
  return (
    <div className="relative px-2 pb-1 pt-2">
      <div className="absolute left-8 right-8 top-[1.6rem] h-1 rounded-full bg-[rgba(0,65,106,0.08)]" aria-hidden="true">
        <motion.div
          className="h-full rounded-full"
          style={{ background: attendanceGradient }}
          initial={false}
          animate={{ width: `${progress * 100}%` }}
          transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 20 }}
        />
      </div>
      <ol className="relative flex justify-between">
        {steps.map((step, index) => {
          const done = index < current;
          const active = index === current;
          const Icon = done ? Check : step.icon;
          const clickable = !active && canGoTo(index);
          return (
            <li key={step.label} className="flex w-20 flex-col items-center gap-1 sm:w-28">
              <motion.button
                type="button"
                disabled={!clickable}
                onClick={() => onGo(index)}
                title={clickable ? `Ir a «${step.label}»` : step.label}
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 transition ${
                  done || active ? 'border-transparent text-white' : 'border-[rgba(0,65,106,0.12)] bg-white text-[var(--unilabor-neutral)]'
                } ${clickable ? 'cursor-pointer hover:brightness-110' : 'cursor-default'}`}
                style={done || active ? { background: attendanceGradient, boxShadow: active ? `0 0 0 6px ${ATTENDANCE.glow}` : undefined } : undefined}
                animate={active && !reduce ? { scale: [1, 1.08, 1] } : { scale: 1 }}
                transition={{ duration: 0.5 }}
                aria-current={active ? 'step' : undefined}
              >
                <Icon size={17} aria-hidden="true" />
              </motion.button>
              <span className={`text-center text-[11px] font-semibold leading-tight ${active ? 'text-[var(--unilabor-ink)]' : 'text-[var(--unilabor-neutral)]'}`}>
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
