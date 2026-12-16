import {
  Activity,
  Award,
  CalendarCheck,
  CalendarClock,
  CalendarRange,
  Cpu,
  Fingerprint,
  FlaskConical,
  MapPinned,
  UserCog,
  IdCard,
  SlidersHorizontal,
  Gauge,
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  CalendarDays,
  ClipboardCheck,
  ClipboardPen,
  Clock,
  FileText,
  GraduationCap,
  Inbox,
  KeyRound,
  Laptop,
  LayoutDashboard,
  ListChecks,
  Layers,
  LifeBuoy,
  Move,
  Palmtree,
  PenLine,
  ShieldCheck,
  Signature,
  Tags,
  Truck,
  UserCircle2,
  Users,
  Wrench,
  type LucideIcon,
  FileCheck2,
  FileSignature,
} from 'lucide-react';
import type { ModuleCode } from '../types/models';

// Fuente unica de la navegacion por modulo. La consumen sidebar (escritorio),
// navbar (movil) y — a futuro — el gating de rutas, para no mantener el menu
// en varios lugares. Cada item se muestra si el usuario tiene el `permission`
// (OR si es arreglo); sin `permission` es siempre visible (p.ej. Mi perfil).
export interface NavItem {
  icon: LucideIcon;
  label: string;
  path: string;
  permission?: string | string[];
  badge?: 'pendingEvaluations' | 'pendingSignatures' | 'unreadNotifications';
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

export const NAV_CONFIG: Record<ModuleCode, NavSection[]> = {
  // Calidad y Desempeño analítico: un permiso por opción, sin compartirlo; así cada una se prende o apaga desde Roles.
  QUALITY: [
    {
      items: [
        { icon: LayoutDashboard, label: 'Principal', path: '/quality/dashboard', permission: 'QUALITY.DASHBOARD.READ' },
        { icon: FileText, label: 'Documentos', path: '/quality/documents', permission: 'QUALITY.DOCUMENTS.READ' },
        { icon: BookOpen, label: 'Sala de lectura', path: '/quality/reading-room', permission: 'QUALITY.READING.MANAGE' },
      ],
    },
    {
      title: 'Indicadores',
      items: [
        { icon: Gauge, label: 'Tablero', path: '/quality/indicators/board', permission: 'QUALITY.INDICATORS.READ' },
        { icon: ClipboardPen, label: 'Captura', path: '/quality/indicators/capture', permission: 'QUALITY.INDICATORS.CAPTURE_READ' },
        { icon: BarChart3, label: 'Comparativo', path: '/quality/indicators/comparison', permission: 'QUALITY.INDICATORS.COMPARE' },
        { icon: SlidersHorizontal, label: 'Configuración', path: '/quality/indicators/configuration', permission: 'QUALITY.INDICATORS.MANAGE' },
      ],
    },
    {
      title: 'Administración',
      items: [
        { icon: Tags, label: 'Categorías', path: '/quality/categories', permission: 'QUALITY.CATEGORIES.WRITE' },
      ],
    },
    {
      title: 'Mi espacio',
      items: [
        { icon: PenLine, label: 'Mis lecturas', path: '/quality/my-readings', permission: 'QUALITY.SELF.READING' },
        { icon: UserCircle2, label: 'Mi perfil', path: '/quality/profile' },
      ],
    },
  ],
  ADMIN: [
    {
      title: 'Administración del sistema',
      items: [
        { icon: Users, label: 'Personal', path: '/admin/users', permission: 'ADMIN.USERS.READ' },
        { icon: KeyRound, label: 'Roles y permisos', path: '/admin/roles', permission: 'ADMIN.ROLES.MANAGE' },
        { icon: ShieldCheck, label: 'Auditoría', path: '/admin/audit', permission: 'ADMIN.AUDIT.READ' },
      ],
    },
    {
      title: 'Mi espacio',
      items: [{ icon: UserCircle2, label: 'Mi perfil', path: '/admin/profile' }],
    },
  ],
  RH: [
    {
      items: [
        { icon: LayoutDashboard, label: 'Dashboard RH', path: '/rh/dashboard', permission: 'RH.EMPLOYEES.READ' },
      ],
    },
    {
      title: 'Expedientes',
      items: [
        { icon: Users, label: 'Colaboradores', path: '/rh/employees', permission: 'RH.EMPLOYEES.READ' },
        { icon: FileText, label: 'Expedientes', path: '/rh/expedients', permission: 'RH.EMPLOYEE_DOCS.READ' },
        { icon: AlertTriangle, label: 'Alertas', path: '/rh/alerts', permission: 'RH.ALERTS.READ' },
        { icon: FileText, label: 'Documentos institucionales', path: '/rh/institutional-documents', permission: 'RH.ACKNOWLEDGEMENTS.MANAGE' },
        { icon: Signature, label: 'Seguimiento de acuses', path: '/rh/acknowledgements', permission: 'RH.ACKNOWLEDGEMENTS.MANAGE' },
        { icon: Briefcase, label: 'Puestos (inducción)', path: '/rh/positions', permission: 'RH.INDUCTION.MANAGE' },
        { icon: LayoutDashboard, label: 'Tablero de inducción', path: '/rh/induction/dashboard', permission: 'RH.INDUCTION.MANAGE' },
        { icon: GraduationCap, label: 'Fases de inducción', path: '/rh/induction', permission: 'RH.INDUCTION.MANAGE' },
        { icon: ClipboardPen, label: 'Supervisión de inducción', path: '/rh/supervision-checklists', permission: 'RH.SUPERVISION.MANAGE' },
        { icon: ClipboardCheck, label: 'Evaluación de competencia', path: '/rh/competency-evaluations', permission: 'RH.COMPETENCY.MANAGE' },
        { icon: FileSignature, label: 'Cartas de asignación', path: '/rh/assignment-letters', permission: 'RH.COMPETENCY.MANAGE' },
        { icon: Gauge, label: 'Tablero de competencia', path: '/rh/competency-dashboard', permission: 'RH.COMPETENCY.MANAGE' },
        { icon: ListChecks, label: 'Personal autorizado', path: '/rh/authorized-personnel', permission: 'RH.COMPETENCY.MANAGE' },
        { icon: PenLine, label: 'Firmas autorizadas', path: '/rh/signature-registry', permission: 'RH.SIGNATURE_REGISTRY.MANAGE' },
      ],
    },
    {
      title: 'Capacitación',
      items: [
        { icon: GraduationCap, label: 'Capacitaciones', path: '/rh/trainings', permission: 'RH.TRAINING.MANAGE' },
        { icon: ClipboardPen, label: 'Capacitación práctica', path: '/rh/practical-capture', permission: 'RH.TRAINING.MANAGE' },
        { icon: BarChart3, label: 'Panel capacitación', path: '/rh/training-dashboard', permission: 'RH.EVAL_GRADING.READ' },
        { icon: ClipboardCheck, label: 'Calificación', path: '/rh/grading', permission: 'RH.EVAL_GRADING.READ' },
        { icon: Clock, label: 'Extemporáneos', path: '/rh/late-requests', permission: 'RH.EVAL_GRADING.READ' },
        { icon: Inbox, label: 'Bandeja de salida', path: '/rh/notifications', permission: 'RH.EVAL_GRADING.READ' },
      ],
    },
    {
      title: 'Configuración',
      items: [
        { icon: Tags, label: 'Secciones', path: '/rh/document-sections', permission: 'RH.DOC_STRUCTURE.MANAGE' },
        { icon: ShieldCheck, label: 'Tipos documentales', path: '/rh/document-types', permission: 'RH.DOC_STRUCTURE.MANAGE' },
        { icon: ShieldCheck, label: 'Auditoría RH', path: '/rh/audit', permission: 'ADMIN.AUDIT.READ' },
      ],
    },
    {
      title: 'Mi espacio',
      items: [
        { icon: FileText, label: 'Mi expediente', path: '/rh/my-expedient', permission: 'RH.SELF.EXPEDIENT' },
        { icon: Fingerprint, label: 'Mi asistencia', path: '/rh/my-attendance', permission: 'ATTENDANCE.SELF.RECORDS' },
        { icon: Palmtree, label: 'Mis vacaciones', path: '/rh/my-vacations', permission: 'ATTENDANCE.SELF.VACATIONS' },
        { icon: GraduationCap, label: 'Mis evaluaciones', path: '/rh/my-evaluations', permission: 'RH.SELF.EVALUATIONS', badge: 'pendingEvaluations' },
        { icon: PenLine, label: 'Sala de lectura', path: '/rh/my-acknowledgements', permission: 'RH.SELF.ACKNOWLEDGEMENTS' },
        { icon: Briefcase, label: 'Mi inducción', path: '/rh/my-induction', permission: 'RH.SELF.INDUCTION' },
        { icon: ClipboardCheck, label: 'Mis supervisiones', path: '/rh/my-supervisions', permission: 'RH.SELF.INDUCTION' },
        { icon: Inbox, label: 'Buzón de firmas', path: '/rh/signature-inbox', permission: 'RH.SELF.INDUCTION', badge: 'pendingSignatures' },
        { icon: Bell, label: 'Mis notificaciones', path: '/rh/my-notifications', badge: 'unreadNotifications' },
        { icon: UserCircle2, label: 'Mi perfil', path: '/rh/profile' },
      ],
    },
  ],
  HELPDESK: [
    {
      items: [
        { icon: LayoutDashboard, label: 'Principal', path: '/helpdesk/dashboard', permission: 'HELPDESK.DASHBOARD.READ' },
        { icon: UserCircle2, label: 'Mi portal', path: '/helpdesk/my-portal', permission: 'HELPDESK.SELF.TICKETS' },
      ],
    },
    {
      title: 'Inventario',
      items: [
        { icon: Laptop, label: 'Activos', path: '/helpdesk/assets', permission: 'HELPDESK.ASSETS.WRITE' },
        { icon: ClipboardCheck, label: 'Entrega-Recepción', path: '/helpdesk/handovers', permission: 'HELPDESK.HANDOVERS.READ' },
        { icon: Move, label: 'Movimientos', path: '/helpdesk/movements', permission: 'HELPDESK.MOVEMENTS.WRITE' },
      ],
    },
    {
      // Todo el ciclo de servicio de los equipos en un solo grupo. Las etiquetas se
      // mantienen completas porque el navbar movil las lista sin titulo de seccion.
      title: 'Mantenimiento',
      items: [
        { icon: CalendarRange, label: 'Programa de mantenimiento', path: '/helpdesk/maintenance-program', permission: 'HELPDESK.MAINTENANCE.READ' },
        { icon: ShieldCheck, label: 'Calibración', path: '/helpdesk/calibration', permission: 'HELPDESK.CALIBRATION.WRITE' },
        { icon: CalendarDays, label: 'Calendario de servicios', path: '/helpdesk/service-calendar', permission: ['HELPDESK.MAINTENANCE.WRITE', 'HELPDESK.CALIBRATION.WRITE'] },
        { icon: BookOpen, label: 'Plantillas de mantenimiento', path: '/helpdesk/maintenance-templates', permission: 'HELPDESK.CATALOGS.MANAGE' },
      ],
    },
    {
      title: 'Soporte',
      items: [
        { icon: LifeBuoy, label: 'Solicitudes', path: '/helpdesk/tickets', permission: 'HELPDESK.TICKETS.READ' },
      ],
    },
    {
      title: 'Configuración',
      items: [
        { icon: Wrench, label: 'Catálogos', path: '/helpdesk/catalogs', permission: 'HELPDESK.CATALOGS.MANAGE' },
        { icon: Building2, label: 'Estructura', path: '/helpdesk/org-structure', permission: 'HELPDESK.ORG.MANAGE' },
        { icon: UserCircle2, label: 'Mi perfil', path: '/helpdesk/profile' },
      ],
    },
  ],
  PROVIDERS: [
    {
      title: 'Acuerdos',
      items: [
        { icon: LayoutDashboard, label: 'Panorama de contratos', path: '/providers/dashboard', permission: ['PROVIDERS.DOCUMENTS.READ', 'PROVIDERS.CLIENTS.DOCUMENTS.READ'] },
        { icon: Truck, label: 'De proveedores', path: '/providers', permission: 'PROVIDERS.CATALOG.READ' },
        { icon: Truck, label: 'De clientes', path: '/providers/clients', permission: 'PROVIDERS.CLIENTS.CATALOG.READ' },
      ],
    },
    {
      title: 'Proveedores',
      items: [
        { icon: Building2, label: 'Proveedores', path: '/providers/catalog', permission: 'PROVIDERS.CATALOG.MANAGE' },
        { icon: Tags, label: 'Categorías', path: '/providers/categories', permission: 'PROVIDERS.CATALOG.MANAGE' },
        { icon: Bell, label: 'Alertas', path: '/providers/config', permission: 'PROVIDERS.CONFIG.MANAGE' },
      ],
    },
    {
      title: 'Clientes',
      items: [
        { icon: Building2, label: 'Clientes', path: '/providers/clients/catalog', permission: 'PROVIDERS.CLIENTS.CATALOG.MANAGE' },
        { icon: Tags, label: 'Categorías', path: '/providers/clients/categories', permission: 'PROVIDERS.CLIENTS.CATALOG.MANAGE' },
        { icon: Bell, label: 'Alertas', path: '/providers/clients/config', permission: 'PROVIDERS.CLIENTS.CONFIG.MANAGE' },
      ],
    },
    {
      title: 'Configuración',
      items: [
        { icon: Layers, label: 'Clasificación', path: '/providers/classifications', permission: 'PROVIDERS.CLASSIFICATIONS.MANAGE' },
        { icon: UserCircle2, label: 'Mi perfil', path: '/providers/profile' },
      ],
    },
  ],
  ATTENDANCE: [
    {
      title: 'Tableros',
      items: [
        { icon: Activity, label: 'Hoy en vivo', path: '/attendance/dashboard', permission: 'ATTENDANCE.RECORDS.READ' },
        { icon: Award, label: 'Compromiso', path: '/attendance/commitment', permission: 'ATTENDANCE.RECORDS.READ' },
      ],
    },
    {
      title: 'Operación',
      items: [
        { icon: CalendarDays, label: 'Días', path: '/attendance/days', permission: 'ATTENDANCE.RECORDS.READ' },
        { icon: Fingerprint, label: 'Checadas', path: '/attendance/punches', permission: 'ATTENDANCE.RECORDS.READ' },
        { icon: CalendarCheck, label: 'Incidencias', path: '/attendance/incidents', permission: 'ATTENDANCE.RECORDS.READ' },
        { icon: Palmtree, label: 'Vacaciones', path: '/attendance/vacations', permission: ['ATTENDANCE.VACATIONS.READ', 'ATTENDANCE.VACATIONS.MANAGE'] },
        { icon: FileCheck2, label: 'Registro de jornada', path: '/attendance/labor-record', permission: 'ATTENDANCE.LABOR_RECORD.EXPORT' },
      ],
    },
    {
      title: 'Horarios',
      items: [
        { icon: CalendarRange, label: 'Calendario', path: '/attendance/schedule', permission: 'ATTENDANCE.RECORDS.READ' },
        { icon: Clock, label: 'Turnos', path: '/attendance/shifts', permission: 'ATTENDANCE.SCHEDULES.WRITE' },
        { icon: IdCard, label: 'Colaboradores', path: '/attendance/employees', permission: 'ATTENDANCE.RECORDS.READ' },
      ],
    },
    {
      title: 'Configuración',
      items: [
        { icon: Cpu, label: 'Relojes', path: '/attendance/devices', permission: 'ATTENDANCE.DEVICES.MANAGE' },
        { icon: SlidersHorizontal, label: 'Parámetros', path: '/attendance/settings', permission: 'ATTENDANCE.SETTINGS.MANAGE' },
        { icon: UserCircle2, label: 'Mi perfil', path: '/attendance/profile' },
      ],
    },
  ],
  ANALYTICAL: [
    {
      title: 'Indicadores',
      items: [
        { icon: Activity, label: 'Tablero anual', path: '/analytical/dashboard', permission: 'ANALYTICAL.DASHBOARD.READ' },
        { icon: ClipboardPen, label: 'Captura', path: '/analytical/capture', permission: 'ANALYTICAL.RESULTS.CAPTURE' },
        { icon: BarChart3, label: 'Resultados', path: '/analytical/results', permission: 'ANALYTICAL.RECORDS.READ' },
        { icon: ListChecks, label: 'Seguimiento', path: '/analytical/followups', permission: 'ANALYTICAL.FOLLOWUPS.READ' },
        { icon: FileSignature, label: 'Cierre mensual', path: '/analytical/closures', permission: 'ANALYTICAL.CLOSURE.READ' },
      ],
    },
    {
      title: 'Configuración',
      items: [
        { icon: MapPinned, label: 'Por sucursal', path: '/analytical/branches', permission: 'ANALYTICAL.BRANCHES.READ' },
        { icon: FlaskConical, label: 'Analitos', path: '/analytical/analytes', permission: 'ANALYTICAL.ANALYTES.READ' },
        { icon: UserCog, label: 'Químicos', path: '/analytical/analysts', permission: 'ANALYTICAL.ANALYSTS.MANAGE' },
        { icon: CalendarClock, label: 'Periodo de captura', path: '/analytical/capture-windows', permission: 'ANALYTICAL.CAPTURE.READ' },
        { icon: UserCircle2, label: 'Mi perfil', path: '/analytical/profile' },
      ],
    },
  ],
};
