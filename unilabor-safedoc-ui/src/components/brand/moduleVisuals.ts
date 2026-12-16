import { BadgeCheck, Boxes, Fingerprint, FlaskConical, Handshake, ShieldCheck, UsersRound, type LucideIcon } from 'lucide-react';
import type { ModuleCode } from '../../types/models';

/**
 * Identidad visual de cada modulo (icono, textos y paleta). La comparten el
 * selector de modulos y el login para que los colores sean los mismos.
 */
export interface ModuleVisual {
  icon: LucideIcon;
  eyebrow: string;
  /** Título de la tarjeta del selector cuando `eyebrow` repetiría el nombre del módulo. */
  shortTitle?: string;
  description: string;
  /** Nombre a mostrar; si se define prevalece sobre el de la BD (titulo mas corto). */
  name?: string;
  /** Paleta del card: degradado [desde, hasta] y color del resplandor. */
  from: string;
  to: string;
  glow: string;
}

export const moduleVisuals: Record<ModuleCode, ModuleVisual> = {
  QUALITY: {
    icon: BadgeCheck,
    eyebrow: 'Calidad',
    description: 'Gestión documental institucional, control de calidad y trazabilidad operativa.',
    from: '#0ea5a4',
    to: '#0b7a75',
    glow: 'rgba(14,165,164,0.35)',
  },
  RH: {
    icon: UsersRound,
    eyebrow: 'Recursos Humanos',
    shortTitle: 'RH',
    description: 'Expediente digital del colaborador, inducción, competencia y gestión de personal.',
    from: '#8b5cf6',
    to: '#6d28d9',
    glow: 'rgba(139,92,246,0.35)',
  },
  HELPDESK: {
    icon: Boxes,
    eyebrow: 'Activos',
    name: 'Gestión de Activos',
    description: 'Inventario y ciclo de vida de activos (ISO 15189), mantenimiento, calibración y mesa de ayuda.',
    from: '#f59e0b',
    to: '#d97706',
    glow: 'rgba(245,158,11,0.35)',
  },
  ADMIN: {
    icon: ShieldCheck,
    eyebrow: 'Administración',
    name: 'Administración del sistema',
    description: 'Usuarios, roles y permisos, y consulta de la bitácora de auditoría.',
    from: '#4f46e5',
    to: '#312e81',
    glow: 'rgba(79,70,229,0.35)',
  },
  PROVIDERS: {
    icon: Handshake,
    eyebrow: 'Acuerdos',
    name: 'Prestación de servicios',
    description: 'Contratos y convenios con proveedores y clientes: vigencia, derogación y trazabilidad.',
    from: '#0ea5e9',
    to: '#1e73b4',
    glow: 'rgba(14,165,233,0.35)',
  },
  ATTENDANCE: {
    icon: Fingerprint,
    eyebrow: 'Asistencias',
    name: 'Control de Asistencias',
    description: 'Horarios, checadas de relojes, incidencias y vacaciones del personal por sucursal.',
    from: '#ec4899',
    to: '#be185d',
    glow: 'rgba(236,72,153,0.35)',
  },
  ANALYTICAL: {
    icon: FlaskConical,
    eyebrow: 'Desempeño analítico',
    shortTitle: 'Analítico',
    name: 'Desempeño Analítico',
    description: 'Indicadores de desempeño analítico (ANA-REG-053): CV, sesgo, sigma y reglas de control por sucursal.',
    from: '#65a30d',
    to: '#3f6212',
    glow: 'rgba(101,163,13,0.35)',
  },
};

/** Orden de presentacion de los modulos en el login. */
export const MODULE_ORDER: ModuleCode[] = ['QUALITY', 'RH', 'HELPDESK', 'ATTENDANCE', 'ANALYTICAL', 'PROVIDERS', 'ADMIN'];

/**
 * Fondo del modulo. Con el rediseño flat (dic-2026) es el color solido fuerte del
 * modulo; se conserva el nombre y la firma para no tocar cada uso (`background`).
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- el angulo se conserva por compatibilidad (antes era degradado)
export const moduleGradient = (visual: Pick<ModuleVisual, 'from' | 'to'>, _angle = 135): string => visual.to;

/**
 * Colores para los iconos del menu y de las tarjetas (iconos coloridos): uno por
 * ruta, estable entre visitas.
 */
export const ICON_PALETTE = ['#0ea5e9', '#8b5cf6', '#f59e0b', '#10b981', '#ec4899', '#6366f1', '#14b8a6', '#f97316', '#84cc16', '#ef4444'];

export const iconColorFor = (key: string): string => {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return ICON_PALETTE[hash % ICON_PALETTE.length]!;
};
