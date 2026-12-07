import { ArrowLeft, Check, Plus } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';

interface WizardSuccessProps {
  folio: string;
  days: number;
  onRestart: () => void;
  /** Volver a Mis vacaciones. */
  onClose: () => void;
}

const BURST_COLORS = ['#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#0ea5e9', '#f97316'];
const BURST = Array.from({ length: 18 }, (_, index) => {
  const angle = (index / 18) * Math.PI * 2;
  const distance = 70 + (index % 3) * 22;
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance, color: BURST_COLORS[index % BURST_COLORS.length]!, size: 6 + (index % 3) * 3 };
});

/** Pantalla final: palomita con resorte, confeti de colores y el folio asignado. */
export const WizardSuccess = ({ folio, days, onRestart, onClose }: WizardSuccessProps) => {
  const reduce = useReducedMotion() ?? false;
  return (
    <div className="flex flex-col items-center px-4 py-8 text-center" role="status">
      <div className="relative flex h-28 w-28 items-center justify-center">
        {reduce
          ? null
          : BURST.map((dot, index) => (
              <motion.span
                key={index}
                className="absolute rounded-full"
                style={{ width: dot.size, height: dot.size, background: dot.color }}
                initial={{ x: 0, y: 0, opacity: 1, scale: 0 }}
                animate={{ x: dot.x, y: dot.y, opacity: 0, scale: 1 }}
                transition={{ duration: 1.1, delay: 0.25, ease: 'easeOut' }}
                aria-hidden="true"
              />
            ))}
        <motion.span
          className="relative inline-flex h-24 w-24 items-center justify-center rounded-full bg-emerald-500 text-white"
          initial={reduce ? false : { scale: 0, rotate: -90 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 14 }}
        >
          <Check size={48} strokeWidth={3} aria-hidden="true" />
        </motion.span>
      </div>
      <motion.div initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>
        <h3 className="mt-5 text-2xl font-black text-slate-800">¡Enviada a RH!</h3>
        <p className="mt-1 text-sm text-slate-500">
          {days} día{days === 1 ? '' : 's'} · folio <b className="text-violet-700">{folio}</b>
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-2xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-violet-700"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Mis vacaciones
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex items-center gap-2 rounded-2xl bg-violet-50 px-5 py-2.5 text-sm font-bold text-violet-700 transition hover:bg-violet-100"
          >
            <Plus size={16} aria-hidden="true" /> Nueva solicitud
          </button>
        </div>
      </motion.div>
    </div>
  );
};
