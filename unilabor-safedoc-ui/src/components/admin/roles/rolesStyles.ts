import { moduleVisuals } from '../../brand/moduleVisuals';

/** Estilos comunes de la pantalla de roles, con el color de Administración. */

export const ADMIN = moduleVisuals.ADMIN;

/** 42 px de alto, igual que SearchableSelect, para que los campos de una fila queden alineados. */
export const rInput =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500';
export const rLabel = 'mb-1.5 block text-xs font-medium text-slate-600';
export const rGhostButton =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-900 disabled:cursor-not-allowed disabled:opacity-50';
export const rPrimaryButton =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#312e81] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-125 disabled:cursor-not-allowed disabled:opacity-50';

/** Renglón de una lista a la izquierda (rol o persona). */
export const listRowClass = (selected: boolean) =>
  `flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition ${selected ? 'bg-indigo-50 ring-1 ring-inset ring-indigo-200' : 'hover:bg-slate-50'}`;
