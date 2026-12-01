import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { FileCheck2, ShieldCheck, Workflow } from 'lucide-react';
import { MODULE_ORDER, moduleGradient, moduleVisuals } from '../brand/moduleVisuals';
import unilaborIcon from '../../assets/icono-UNILABOR.png';

const ROTATE_MS = 4500;
const EASE = [0.22, 1, 0.36, 1] as const;

const PILLARS = [
  { icon: ShieldCheck, label: 'ISO 15189:2022' },
  { icon: Workflow, label: 'Trazabilidad completa' },
  { icon: FileCheck2, label: 'Evidencia firmada' },
];

const moduleName = (code: (typeof MODULE_ORDER)[number]): string => moduleVisuals[code].name ?? moduleVisuals[code].eyebrow;

/**
 * Panel de presentacion del login: marca, mensaje y una vitrina que recorre los
 * modulos con sus colores (los mismos del selector de modulos). Se puede elegir
 * un modulo; con movimiento reducido no rota sola.
 */
export const LoginShowcase = ({ reduce }: { reduce: boolean }) => {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (reduce || paused) return undefined;
    const timer = window.setInterval(() => setActive((current) => (current + 1) % MODULE_ORDER.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [reduce, paused]);

  const code = MODULE_ORDER[active]!;
  const visual = moduleVisuals[code];
  const Icon = visual.icon;
  const gradient = moduleGradient(visual);

  return (
    <div className="relative z-10 flex h-full w-full flex-col justify-between gap-8 p-10 xl:p-14">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: EASE }}
        className="flex items-center gap-3"
      >
        <img src={unilaborIcon} alt="UNILABOR" className="h-12 w-12 rounded-2xl bg-white p-1.5 shadow-lg shadow-[rgba(0,65,106,0.12)]" />
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.3em] text-[var(--color-brand-500)]">SafeDoc · UNILABOR</p>
          <p className="text-sm font-semibold text-[var(--color-brand-700)]">Sistema electrónico documental</p>
        </div>
      </motion.div>

      <div className="max-w-xl">
        <motion.h1
          initial={reduce ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.1, ease: EASE }}
          className="text-4xl font-black leading-[1.1] text-[var(--color-brand-700)] xl:text-[3.25rem]"
        >
          Todo tu laboratorio,{' '}
          <span className="bg-gradient-to-r from-[#0ea5a4] via-[#8b5cf6] to-[#ec4899] bg-clip-text text-transparent">en un solo lugar</span>
        </motion.h1>
        <motion.p
          initial={reduce ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2, ease: EASE }}
          className="mt-5 text-base leading-7 text-[var(--unilabor-neutral)] xl:text-lg"
        >
          Documentos, personal, activos, asistencias y acuerdos con trazabilidad bajo ISO 15189:2022.
        </motion.p>

        {/* Vitrina del modulo en turno */}
        <div
          className="relative mt-8 h-44 overflow-hidden rounded-3xl border border-white/70 bg-white/75 shadow-[0_24px_60px_-24px_rgba(0,65,106,0.4)] backdrop-blur-xl"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={code}
              initial={reduce ? false : { opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduce ? undefined : { opacity: 0, x: -24 }}
              transition={{ duration: 0.45, ease: EASE }}
              className="absolute inset-0 flex items-start gap-5 p-6"
            >
              <span className="absolute inset-x-0 top-0 h-1.5" style={{ background: gradient }} aria-hidden="true" />
              <span className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full opacity-60 blur-3xl" style={{ background: visual.glow }} aria-hidden="true" />
              <Icon className="pointer-events-none absolute -bottom-5 -right-3 h-32 w-32 opacity-[0.07]" style={{ color: visual.to }} strokeWidth={1.5} aria-hidden="true" />
              <span
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-white"
                style={{ background: gradient, boxShadow: `0 14px 30px -10px ${visual.glow}` }}
              >
                <Icon size={26} aria-hidden="true" />
              </span>
              <div className="relative min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.24em]" style={{ color: visual.to }}>
                  Módulo {active + 1} de {MODULE_ORDER.length}
                </p>
                <p className="mt-1 text-xl font-black text-[var(--unilabor-ink)]">{moduleName(code)}</p>
                <p className="mt-2 text-sm leading-6 text-[var(--unilabor-neutral)]">{visual.description}</p>
              </div>
            </motion.div>
          </AnimatePresence>
          {/* Avance hasta el siguiente modulo */}
          {!reduce ? (
            <motion.span
              key={`bar-${code}-${paused ? 'p' : 'r'}`}
              className="absolute bottom-0 left-0 h-1"
              style={{ background: gradient }}
              initial={{ width: '0%' }}
              animate={{ width: paused ? '0%' : '100%' }}
              transition={{ duration: paused ? 0 : ROTATE_MS / 1000, ease: 'linear' }}
              aria-hidden="true"
            />
          ) : null}
        </div>

        {/* Selector de modulos de la vitrina */}
        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Módulos de SafeDoc">
          {MODULE_ORDER.map((item, index) => {
            const itemVisual = moduleVisuals[item];
            const ItemIcon = itemVisual.icon;
            const selected = index === active;
            return (
              <motion.button
                key={item}
                type="button"
                role="tab"
                aria-selected={selected}
                title={moduleName(item)}
                onClick={() => setActive(index)}
                initial={reduce ? false : { opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.4, delay: reduce ? 0 : 0.35 + index * 0.06, ease: EASE }}
                whileHover={reduce ? undefined : { y: -3 }}
                className={`flex h-11 w-11 items-center justify-center rounded-2xl transition-colors ${
                  selected ? 'text-white shadow-lg' : 'bg-white/70 text-[var(--color-brand-700)] hover:bg-white'
                }`}
                style={selected ? { background: moduleGradient(itemVisual), boxShadow: `0 10px 24px -10px ${itemVisual.glow}` } : undefined}
              >
                <ItemIcon size={18} style={selected ? undefined : { color: itemVisual.to }} aria-hidden="true" />
                <span className="sr-only">{moduleName(item)}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      <motion.ul
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6, delay: 0.6 }}
        className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-[var(--color-brand-700)]"
      >
        {PILLARS.map(({ icon: PillarIcon, label }) => (
          <li key={label} className="inline-flex items-center gap-2">
            <PillarIcon size={16} className="text-[var(--color-brand-500)]" aria-hidden="true" /> {label}
          </li>
        ))}
      </motion.ul>
    </div>
  );
};
