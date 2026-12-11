import { moduleVisuals } from '../../brand/moduleVisuals';

// Lenguaje visual del módulo de Calidad: el teal de su tarjeta en
// /select-module (moduleVisuals.QUALITY) sobre superficies blancas y limpias.

export const QUALITY = moduleVisuals.QUALITY;

export const qualityGradient = (angle = 135, accent: QualityAccent = QUALITY): string =>
  `linear-gradient(${angle}deg, ${accent.from}, ${accent.to})`;

/** Color de otro módulo para reutilizar la pieza (por defecto, el teal de Calidad). */
export interface QualityAccent {
  from: string;
  to: string;
  glow: string;
}


/** Superficie base: vidrio esmerilado, borde fino y sombra suave en dos capas. */
export const qCard =
  'rounded-2xl border border-white/80 bg-white/70 ring-1 ring-slate-900/[0.04] backdrop-blur-xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_14px_36px_-20px_rgba(15,23,42,0.18)]';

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
