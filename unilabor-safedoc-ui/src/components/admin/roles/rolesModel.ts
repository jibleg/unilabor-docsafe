import { KeyRound, type LucideIcon } from 'lucide-react';
import type { ModuleCode, RbacPermission, RbacRoleSummary } from '../../../types/models';
import { matchesSearch } from '../../../utils/search';
import { MODULE_ORDER, moduleVisuals } from '../../brand/moduleVisuals';

/** Textos, orden y agrupación de la pantalla de roles (funciones puras). */

const NO_MODULE = 'GLOBAL';
const keyOf = (code: string | null | undefined) => (code ?? NO_MODULE).toUpperCase();

export const moduleInfo = (code: string | null | undefined): { label: string; icon: LucideIcon; color: string } => {
  const visual = moduleVisuals[keyOf(code) as ModuleCode];
  return visual ? { label: visual.eyebrow, icon: visual.icon, color: visual.to } : { label: code ?? 'General', icon: KeyRound, color: '#475569' };
};

/** Agrupa por módulo en el orden del selector de módulos; `first` va adelante y lo que no tiene módulo, al final. */
export const groupByModule = <T extends { module_code: string | null }>(items: T[], first?: string | null): Array<[string, T[]]> => {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(keyOf(item.module_code), [...(groups.get(keyOf(item.module_code)) ?? []), item]);
  const rank = (key: string) => {
    if (first && key === keyOf(first)) return -1;
    const index = MODULE_ORDER.indexOf(key as ModuleCode);
    return index < 0 ? MODULE_ORDER.length : index;
  };
  return [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b));
};

const prefixOf = (name: string) => (name.includes(' · ') ? name.slice(0, name.indexOf(' · ')) : null);

/** «Calidad · Editor» dentro del grupo Calidad se lee «Editor»: quita el prefijo más usado del grupo. */
export const shortRoleNames = (roles: RbacRoleSummary[]): Map<number, string> => {
  const uses = new Map<string, number>();
  for (const role of roles) {
    const prefix = prefixOf(role.name);
    if (prefix) uses.set(prefix, (uses.get(prefix) ?? 0) + 1);
  }
  const common = [...uses.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return new Map(roles.map((role) => [role.id, common && prefixOf(role.name) === common ? role.name.slice(common.length + 3) : role.name]));
};

/** Tema de cada permiso (la parte media de su código). */
const TOPIC_LABELS: Record<string, string> = {
  SELF: 'Lo propio',
  'QUALITY.CATEGORIES': 'Categorías',
  'QUALITY.DASHBOARD': 'Principal',
  'QUALITY.DOCUMENTS': 'Documentos',
  'QUALITY.INDICATORS': 'Indicadores',
  'QUALITY.READING': 'Sala de Lectura',
  'RH.ACKNOWLEDGEMENTS': 'Acuses de lectura',
  'RH.ALERTS': 'Alertas',
  'RH.COMPETENCY': 'Competencia',
  'RH.DOC_STRUCTURE': 'Estructura del expediente',
  'RH.EMPLOYEE_DOCS': 'Expedientes',
  'RH.EMPLOYEES': 'Colaboradores',
  'RH.EVAL_GRADING': 'Calificación de evaluaciones',
  'RH.INDUCTION': 'Puestos e inducción',
  'RH.SIGNATURE_INBOX': 'Buzón de firmas',
  'RH.SIGNATURE_REGISTRY': 'Firmas autorizadas',
  'RH.SUPERVISION': 'Supervisión',
  'RH.TRAINING': 'Capacitación',
  'HELPDESK.ASSETS': 'Activos',
  'HELPDESK.CALIBRATION': 'Calibración',
  'HELPDESK.CATALOGS': 'Catálogos',
  'HELPDESK.DASHBOARD': 'Tablero',
  'HELPDESK.HANDOVERS': 'Entrega-recepción',
  'HELPDESK.MAINTENANCE': 'Mantenimiento',
  'HELPDESK.MOVEMENTS': 'Movimientos',
  'HELPDESK.ORG': 'Estructura organizacional',
  'HELPDESK.TICKETS': 'Solicitudes de soporte',
  'PROVIDERS.CATALOG': 'Proveedores',
  'PROVIDERS.CLASSIFICATIONS': 'Clasificaciones',
  'PROVIDERS.CLIENTS.CATALOG': 'Clientes',
  'PROVIDERS.CLIENTS.CONFIG': 'Alertas de clientes',
  'PROVIDERS.CLIENTS.DOCUMENTS': 'Documentos de clientes',
  'PROVIDERS.CONFIG': 'Alertas de proveedores',
  'PROVIDERS.DOCUMENTS': 'Documentos de proveedores',
  'ATTENDANCE.DEVICES': 'Relojes',
  'ATTENDANCE.IDENTITY': 'CURP y patrones',
  'ATTENDANCE.INCIDENTS': 'Incidencias',
  'ATTENDANCE.LABOR_RECORD': 'Registro de jornada',
  'ATTENDANCE.RECORDS': 'Consulta',
  'ATTENDANCE.SCHEDULES': 'Turnos y horarios',
  'ATTENDANCE.SETTINGS': 'Parámetros',
  'ATTENDANCE.VACATIONS': 'Vacaciones',
  'ANALYTICAL.ANALYSTS': 'Químicos',
  'ANALYTICAL.ANALYTES': 'Analitos',
  'ANALYTICAL.BRANCHES': 'Por sucursal',
  'ANALYTICAL.CAPTURE': 'Periodo de captura',
  'ANALYTICAL.CATALOG': 'Configuración',
  'ANALYTICAL.CLOSURE': 'Cierre mensual',
  'ANALYTICAL.DASHBOARD': 'Tablero anual',
  'ANALYTICAL.FOLLOWUPS': 'Seguimiento',
  'ANALYTICAL.RECORDS': 'Resultados',
  'ANALYTICAL.RESULTS': 'Captura y seguimiento',
  'ADMIN.AUDIT': 'Auditoría',
  'ADMIN.ROLES': 'Roles',
  'ADMIN.USER_CATEGORIES': 'Categorías de usuarios',
  'ADMIN.USERS': 'Usuarios',
};

export const topicOf = (permission: RbacPermission): string => {
  const path = permission.code.split('.').slice(0, -1);
  return TOPIC_LABELS[path.join('.')] ?? TOPIC_LABELS[path[1] ?? ''] ?? permission.resource;
};

export const permissionText = (permission: RbacPermission) => permission.description ?? `${permission.resource}.${permission.action}`;

/** Permisos de un módulo agrupados por tema, en el orden recibido. */
export const groupByTopic = (permissions: RbacPermission[]): Array<[string, RbacPermission[]]> => {
  const groups = new Map<string, RbacPermission[]>();
  for (const permission of permissions) groups.set(topicOf(permission), [...(groups.get(topicOf(permission)) ?? []), permission]);
  return [...groups.entries()];
};

export const permissionMatches = (permission: RbacPermission, search: string) =>
  matchesSearch(search, permissionText(permission), permission.code, topicOf(permission), moduleInfo(permission.module_code).label);

/** Lo que falta por guardar entre lo guardado y el borrador. */
export const diffOf = <T>(saved: Iterable<T>, draft: Set<T>) => {
  const base = new Set(saved);
  return {
    added: [...draft].filter((item) => !base.has(item)).length,
    removed: [...base].filter((item) => !draft.has(item)).length,
  };
};

const CLOSURE_VIEW = 'ANALYTICAL.CLOSURE.READ';

/** Por qué un rol con permisos de firma del cierre mensual no podría firmar (null si está bien). */
export const closureSignWarning = (moduleCode: string | null, draft: Set<string>): string | null => {
  if (![...draft].some((code) => code.startsWith('ANALYTICAL.CLOSURE.') && code !== CLOSURE_VIEW)) return null;
  // El superusuario los tiene para administrar; no firma y no hace falta avisarlo.
  if (keyOf(moduleCode) === 'ADMIN') return null;
  if (keyOf(moduleCode) !== 'ANALYTICAL') return 'Las firmas del cierre mensual solo funcionan en roles del módulo Desempeño analítico.';
  if (!draft.has(CLOSURE_VIEW)) return 'Para firmar también necesita el permiso de ver «Cierre mensual».';
  return null;
};

/** Código sugerido para un rol nuevo: módulo y nombre, sin acentos ni espacios. */
export const suggestRoleCode = (moduleCode: string, name: string) =>
  [moduleCode, name]
    .join(' ')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
