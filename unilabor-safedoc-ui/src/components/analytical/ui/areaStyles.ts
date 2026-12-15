import { Droplet, FlaskConical, Layers, Microscope, ShieldPlus, TestTube, Timer, type LucideIcon } from 'lucide-react';
import { normalizeSearch } from '../../../utils/search';

export interface AreaStyle {
  icon: LucideIcon;
  /** Nombre del área sobre blanco. */
  text: string;
  /** Fondo del encabezado del grupo y de la etiqueta. */
  tint: string;
  /** Recuadro del ícono (ícono blanco). */
  solid: string;
}

// Sin verde, ámbar ni rojo: en el módulo ya significan aceptable, aviso y rechazo.
const PINK = { text: 'text-pink-800', tint: 'bg-pink-50', solid: 'bg-pink-700' };
const BLUE = { text: 'text-blue-800', tint: 'bg-blue-50', solid: 'bg-blue-700' };
const CYAN = { text: 'text-cyan-800', tint: 'bg-cyan-50', solid: 'bg-cyan-700' };
const VIOLET = { text: 'text-violet-800', tint: 'bg-violet-50', solid: 'bg-violet-700' };
const STONE = { text: 'text-stone-800', tint: 'bg-stone-100', solid: 'bg-stone-600' };
const INDIGO = { text: 'text-indigo-800', tint: 'bg-indigo-50', solid: 'bg-indigo-700' };
const FUCHSIA = { text: 'text-fuchsia-800', tint: 'bg-fuchsia-50', solid: 'bg-fuchsia-700' };

/** Por raíz del nombre: aguanta renombres menores («Química», «Química Clínica»). */
const KNOWN: Array<[string, AreaStyle]> = [
  ['hemat', { icon: Droplet, ...PINK }],
  ['coag', { icon: Timer, ...BLUE }],
  ['quim', { icon: FlaskConical, ...CYAN }],
  ['inmuno', { icon: ShieldPlus, ...VIOLET }],
  ['uro', { icon: TestTube, ...STONE }],
  ['micro', { icon: Microscope, ...INDIGO }],
];

/** Áreas nuevas del catálogo: color fijo según su nombre. */
const OTHERS = [INDIGO, FUCHSIA, STONE];

/** Ícono y color del área, iguales en todas las páginas del módulo. */
export const areaStyle = (name: string): AreaStyle => {
  const key = normalizeSearch(name);
  const known = KNOWN.find(([root]) => key.startsWith(root));
  if (known) return known[1];
  const hash = [...key].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return { icon: Layers, ...OTHERS[hash % OTHERS.length]! };
};
