import { motion } from 'motion/react';
import { MODULE_ORDER, moduleVisuals } from './moduleVisuals';

/** Empieza y termina en el mismo color para que el recorrido no tenga salto. */
const FLOW = 'linear-gradient(90deg, #0b7a75, #1e73b4, #6d28d9, #be185d, #c2410c, #0b7a75)';
const LETTERS = { backgroundImage: FLOW, backgroundSize: '200% 100%' };

/** «SafeDoc · UNILABOR» con los colores de los módulos, que recorren las letras, y una línea con un tramo por módulo. */
export const BrandWordmark = ({ reduce }: { reduce: boolean }) => (
  <motion.div className="w-fit" initial={reduce ? false : { opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
    <motion.p
      className="flex items-baseline gap-2 bg-clip-text text-xs font-bold text-transparent sm:text-sm"
      style={LETTERS}
      animate={reduce ? undefined : { backgroundPosition: ['0% 0%', '200% 0%'] }}
      transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
    >
      <span className="tracking-[0.08em]">SafeDoc</span>
      <span className="tracking-[0.2em] sm:tracking-[0.24em]">UNILABOR</span>
    </motion.p>
    <span className="mt-1 flex gap-1" aria-hidden="true">
      {MODULE_ORDER.map((code, index) => (
        <motion.span
          key={code}
          className="h-1 flex-1 origin-left rounded-full"
          style={{ background: moduleVisuals[code].to }}
          initial={reduce ? false : { scaleX: 0 }}
          animate={reduce ? { scaleX: 1 } : { scaleX: 1, opacity: [1, 0.35, 1] }}
          transition={{
            scaleX: { duration: 0.4, delay: 0.25 + index * 0.07, ease: 'easeOut' },
            opacity: { duration: 1.2, delay: 2 + index * 0.16, repeat: Infinity, repeatDelay: 4, ease: 'easeInOut' },
          }}
        />
      ))}
    </span>
  </motion.div>
);
