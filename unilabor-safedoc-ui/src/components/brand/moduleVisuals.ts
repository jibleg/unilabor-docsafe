import { BadgeCheck, Boxes, Fingerprint, FlaskConical, Handshake, ShieldCheck, UsersRound, type LucideIcon } from 'lucide-react';
import type { ModuleCode } from '../../types/models';

/**
 * Identidad visual de cada modulo (icono, textos y paleta). La comparten el
 * selector de modulos y el login para que los colores sean los mismos.
 */
export interface ModuleVisual {
  icon: LucideIcon;
  eyebrow: string;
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
    name: 'Desempeño Analítico',
    description: 'Indicadores de desempeño analítico (ANA-REG-053): CV, sesgo, sigma y reglas de control por sucursal.',
    from: '#65a30d',
    to: '#3f6212',
    glow: 'rgba(101,163,13,0.35)',
  },
};

/** Orden de presentacion de los modulos en el login. */
export const MODULE_ORDER: ModuleCode[] = ['QUALITY', 'RH', 'HELPDESK', 'ATTENDANCE', 'ANALYTICAL', 'PROVIDERS', 'ADMIN'];

/** Degradado del modulo, de su color claro a su color fuerte. */
export const moduleGradient = (visual: Pick<ModuleVisual, 'from' | 'to'>, angle = 135): string =>
  `linear-gradient(${angle}deg, ${visual.from}, ${visual.to})`;
