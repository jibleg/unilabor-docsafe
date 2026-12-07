import { Check } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { WIZARD_STEPS } from './wizardLogic';

interface WizardStepperProps {
  current: number;
  /** Último paso al que se puede saltar (los anteriores están completos). */
  reachable: number;
  onJump: (index: number) => void;
}

/** Barra de pasos: círculos de color plano unidos por una pista que se llena con el avance. */
export const WizardStepper = ({ current, reachable, onJump }: WizardStepperProps) => {
  const reduce = useReducedMotion() ?? false;
  const progress = (current / (WIZARD_STEPS.length - 1)) * 100;
  const tint = WIZARD_STEPS[current]!.color;
  return (
    <nav aria-label="Pasos de la solicitud" className="relative">
      <div className="absolute inset-x-5 top-5 h-1.5 rounded-full bg-slate-100 sm:inset-x-8" aria-hidden="true">
        <motion.div
          className="h-full rounded-full"
          initial={false}
          animate={{ width: `${progress}%`, backgroundColor: tint }}
          transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 20 }}
        />
      </div>
      <ol className="relative flex justify-between">
        {WIZARD_STEPS.map((step, index) => {
          const Icon = step.icon;
          const done = index < current;
          const active = index === current;
          const enabled = index <= reachable && !active;
          return (
            <li key={step.id} className="flex w-10 flex-col items-center sm:w-16">
              <motion.button
                type="button"
                disabled={!enabled}
                onClick={() => onJump(index)}
                title={step.label}
                aria-label={`Paso ${index + 1}: ${step.label}`}
                aria-current={active ? 'step' : undefined}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors ${enabled ? 'cursor-pointer' : 'cursor-default'}`}
                initial={false}
                animate={{
                  backgroundColor: done || active ? step.color : '#e2e8f0',
                  color: done || active ? '#ffffff' : '#64748b',
                  scale: active && !reduce ? 1.12 : 1,
                }}
                whileHover={enabled && !reduce ? { scale: 1.08 } : undefined}
                whileTap={enabled && !reduce ? { scale: 0.94 } : undefined}
                transition={{ type: 'spring', stiffness: 300, damping: 20 }}
              >
                {done ? <Check size={18} strokeWidth={3} aria-hidden="true" /> : <Icon size={18} aria-hidden="true" />}
              </motion.button>
              <span
                className={`mt-1.5 text-center text-[10px] font-bold uppercase tracking-wide sm:text-[11px] ${active ? '' : 'hidden sm:block'}`}
                style={{ color: active ? step.color : '#94a3b8' }}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
