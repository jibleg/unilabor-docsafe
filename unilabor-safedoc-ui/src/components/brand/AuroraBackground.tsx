import { motion } from 'motion/react';

/** Manchas de color del fondo con la paleta de los modulos (se mueven lento; quietas si el sistema pide menos movimiento). */
const AURORAS = [
  { color: 'rgba(14,165,164,0.28)', className: 'left-[-10%] top-[-12%] h-[28rem] w-[28rem]', x: [0, 60, 0], y: [0, 40, 0] },
  { color: 'rgba(139,92,246,0.25)', className: 'right-[-8%] top-[8%] h-[26rem] w-[26rem]', x: [0, -50, 0], y: [0, 60, 0] },
  { color: 'rgba(236,72,153,0.20)', className: 'bottom-[-14%] left-[20%] h-[30rem] w-[30rem]', x: [0, 40, 0], y: [0, -50, 0] },
  { color: 'rgba(245,158,11,0.18)', className: 'bottom-[-10%] right-[5%] h-[22rem] w-[22rem]', x: [0, -30, 0], y: [0, -30, 0] },
];

/** Fondo de auroras de color y reticula sutil (selector de modulos y login). */
export const AuroraBackground = ({ reduce }: { reduce: boolean }) => (
  <div className="pointer-events-none absolute inset-0" aria-hidden="true">
    {AURORAS.map((aurora, index) => (
      <motion.span
        key={index}
        className={`absolute rounded-full blur-3xl ${aurora.className}`}
        style={{ background: aurora.color }}
        animate={reduce ? undefined : { x: aurora.x, y: aurora.y }}
        transition={{ duration: 18 + index * 4, repeat: Infinity, ease: 'easeInOut' }}
      />
    ))}
    <div className="absolute inset-0 bg-[linear-gradient(rgba(0,65,106,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(0,65,106,0.05)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" />
  </div>
);
