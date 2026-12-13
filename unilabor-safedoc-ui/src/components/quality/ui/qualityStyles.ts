import { moduleVisuals } from '../../brand/moduleVisuals';

// Lenguaje visual del módulo de Calidad: el teal de su tarjeta en
// /select-module (moduleVisuals.QUALITY) sobre superficies blancas y limpias.

export const QUALITY = moduleVisuals.QUALITY;

/** Fondo del acento: solido en el rediseño flat (se conserva la firma). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- el angulo se conserva por compatibilidad (antes era degradado)
export const qualityGradient = (_angle = 135, accent: QualityAccent = QUALITY): string => accent.to;

/** Color de otro módulo para reutilizar la pieza (por defecto, el teal de Calidad). */
export interface QualityAccent {
  from: string;
  to: string;
  glow: string;
}


/** Superficie base flat: blanco solido con borde fino. */
export const qCard = 'rounded-2xl border border-[var(--line)] bg-white transition-colors duration-200';

/** Entrada escalonada: `style={rise(i)}` junto a la clase `myv-rise`. */
export const rise = (index: number, base = 0, step = 60): { animationDelay: string } => ({
  animationDelay: `${base + index * step}ms`,
});

export const qLabel = 'mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500';

export const qInput =
  'w-full rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10';

export const qGhostButton =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/70 px-3.5 py-2 text-sm font-medium text-slate-700 backdrop-blur transition hover:border-teal-300 hover:bg-teal-50/50 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-50';

export const qIconButton =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-teal-50 hover:text-teal-700 disabled:cursor-not-allowed disabled:opacity-40';

export const qDangerIconButton =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40';

export const qChip = 'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium';
