import type { AuditActivity } from '../../../types/models';

/** Textos de la bitácora (funciones puras): del código guardado a una frase que se entiende. */

/** Frases propias de los movimientos más usados o que no salen bien por partes. */
const ACTIONS: Record<string, string> = {
  LOGIN: 'Inició sesión',
  LOGOUT: 'Cerró sesión',
  ATTENDANCE_CURP_VIEWED: 'Consultó la CURP de un colaborador',
  ATTENDANCE_OVERTIME_AUTHORIZED: 'Autorizó horas extra',
  ATTENDANCE_PUNCH_APPROVED: 'Aprobó una checada',
  ATTENDANCE_PUNCH_LINKED: 'Vinculó una checada',
  ATTENDANCE_PUNCHES_LINKED_BY_NUMBER: 'Vinculó checadas por número de empleado',
  ATTENDANCE_PUNCH_MANUAL_CREATED: 'Registró una checada manual',
  ATTENDANCE_FACE_PHOTO_VIEWED: 'Abrió la foto de rostro de un colaborador',
  ATTENDANCE_PUNCH_PHOTO_VIEWED: 'Abrió la foto de una checada',
  ATTENDANCE_CONTINGENCY_CAPTURED: 'Capturó registros de contingencia',
  ATTENDANCE_CONTINGENCY_SHEET_DOWNLOADED: 'Descargó la hoja de contingencia',
  ATTENDANCE_LABOR_RECORD_DOWNLOADED: 'Descargó el registro de jornada',
  ATTENDANCE_LABOR_RECORD_VERIFIED: 'Verificó un registro de jornada',
  ATTENDANCE_SELF_RECORD_DOWNLOADED: 'Descargó su registro de jornada',
  ATTENDANCE_CLARIFICATION_REQUESTED: 'Pidió una aclaración de asistencia',
  ATTENDANCE_CLARIFICATION_ACCEPTED: 'Aceptó una aclaración de asistencia',
  ATTENDANCE_PRIVACY_NOTICE_ENFORCEMENT_CHANGED: 'Cambió el bloqueo por aviso de privacidad',
  ATTENDANCE_PRIVACY_NOTICE_PUBLISHED: 'Publicó el aviso de privacidad',
  ATTENDANCE_PRIVACY_NOTICE_WITHDRAWN: 'Retiró el aviso de privacidad',
  ATTENDANCE_BIOMETRICS_DELETED: 'Eliminó los datos biométricos de un colaborador',
  PASSWORD_CHANGE: 'Cambió su contraseña',
  PASSWORD_RECOVERY_REQUEST: 'Pidió recuperar su contraseña',
  AVATAR_UPLOAD: 'Cambió su foto de perfil',
  AVATAR_DELETE: 'Quitó su foto de perfil',
  USER_CREATE: 'Creó una cuenta',
  USER_UPDATE: 'Editó una cuenta',
  USER_DELETE: 'Desactivó una cuenta',
  USER_PASSWORD_RESET: 'Envió una contraseña nueva',
  USER_CATEGORY_ASSIGN: 'Cambió las categorías de una cuenta',
  VIEW: 'Consultó un documento',
  UPLOAD: 'Publicó un documento',
  UPDATE: 'Editó un documento',
  DELETE: 'Eliminó un documento',
  ENABLE: 'Activó un documento',
  DISABLE: 'Desactivó un documento',
  SUPERSEDE: 'Reemplazó la versión de un documento',
  REPLACE_UPLOAD: 'Subió una nueva versión de un documento',
  QUALITY_READING_SIGN: 'Firmó la lectura de un documento',
  QUALITY_READING_REOPENED: 'Reabrió una lectura',
  QUALITY_READING_EXTEND_BULK: 'Amplió el plazo de varias lecturas',
  QUALITY_INDICATOR_CREATE: 'Creó un indicador',
  QUALITY_INDICATOR_UPDATE: 'Editó un indicador',
  QUALITY_INDICATOR_TARGET_SET: 'Definió la meta de un indicador',
  QUALITY_INDICATOR_BRANCH_SET: 'Configuró un indicador en una unidad',
  QUALITY_INDICATOR_RESULT_CAPTURED: 'Capturó un indicador',
  QUALITY_INDICATOR_RESULT_CORRECTED: 'Corrigió la captura de un indicador',
  QUALITY_INDICATOR_UNLOCK_OPENED: 'Autorizó capturar un indicador fuera de plazo',
  QUALITY_INDICATOR_SHEET_VIEWED: 'Abrió la ficha de un indicador',
  QUALITY_INDICATOR_UNLOCK_ENDED: 'Terminó la autorización para capturar un indicador',
  RH_DOC_SIGNED: 'Firmó un registro',
  RH_EVAL_SUBMIT: 'Entregó una evaluación',
  RH_EVAL_GRADE: 'Calificó una evaluación',
  RH_EVAL_VIEW_RESPONSES: 'Consultó las respuestas de una evaluación',
  RH_EVAL_AUTHORIZE_LATE: 'Autorizó una evaluación fuera de plazo',
  RH_QUESTION_BANK_REVIEW: 'Revisó el banco de preguntas',
  RH_INDUCTION_READING_REOPENED: 'Reabrió una lectura de inducción',
  RH_INDUCTION_READING_EXEMPTED: 'Dio por terminada una lectura de inducción',
  RH_INDUCTION_ADVANCED: 'Avanzó una fase de inducción',
  RH_INDUCTION_RETRY_AUTHORIZED: 'Autorizó un nuevo intento de inducción',
  RH_INDUCTION_COMPETENCY_AUTO_STARTED: 'Se inició la evaluación de competencia',
  RH_SUPERVISION_SUPERVISOR_ASSIGNED: 'Asignó al supervisor',
  RH_COMP_EVAL_CERTIFICATE_ISSUED: 'Emitió la constancia de competencia',
  RH_ACK_SIGNED_COPY_VIEW: 'Consultó un acuse firmado',
  RH_EMPLOYEE_TEMP_REACTIVATE: 'Reactivó temporalmente a un colaborador',
  RH_EMPLOYEE_TEMP_DEACTIVATE: 'Desactivó temporalmente a un colaborador',
  RH_XLAB_LINK_CREATE: 'Vinculó una cuenta de X-Lab',
  RH_SIGNATURE_REGISTRY_ROW_SAVE: 'Guardó un renglón de firmas autorizadas',
  RH_ASSIGNMENT_LETTER_ALIGNED: 'Igualó una carta de asignación de puesto con su modelo',
  RH_ASSIGNMENT_POSITION_DEFAULT_SET: 'Definió la carta predeterminada de un puesto',
  RH_INDUCTION_GRACE_ENDED: 'Adelantó el inicio de una fase de inducción',
  RH_INDUCTION_ADVANCE_GRACE: 'Cambió la espera entre fases de inducción',
  RH_INDUCTION_ADVANCE_RECONCILE: 'Puso al día el avance de una fase de inducción',
  RH_INDUCTION_AUTO_ADVANCE: 'Cambió el avance automático de una fase de inducción',
  RH_INDUCTION_EVALUATION_RULES: 'Cambió las reglas de evaluación de una fase de inducción',
  RH_INDUCTION_LINKS_REPAIRED: 'Actualizó un documento de inducción a su versión vigente',
  RH_INDUCTION_LINKS_MOVED: 'Actualizó un documento de inducción a su versión vigente',
  RH_INDUCTION_ATTEMPT_RESET: 'Reabrió un intento de evaluación de inducción',
  RH_INDUCTION_ATTEMPT_RESET_SCRIPT: 'Reabrió un intento de evaluación de inducción',
  RH_EVAL_ATTEMPT_CLOSED_BY_SCRIPT: 'Cerró un intento de evaluación',
  RH_EVAL_PRACTICAL_CAPTURE: 'Capturó una evaluación práctica',
  RH_COMP_EVAL_AUTH_LEVEL: 'Cambió el nivel de autorización de una competencia',
  RH_SUPERVISION_AREA_SIGNATORY_CHANGED: 'Cambió quién firma la supervisión de un área',
  RH_SUPERVISION_UNIT_SIGNATORY_CHANGED: 'Cambió quién firma la supervisión de una unidad',
  RH_SUPERVISION_DRAFTS_GENERATED: 'Generó borradores de supervisión',
  RH_FORM_SIGNER_SET: 'Definió al firmante de un formato',
  RH_POSITION_COURSE_LINKED: 'Ligó una capacitación a un puesto',
  RH_ROLES_SET_VIEWER: 'Cambió a solo consulta los roles de RH',
  RH_XLAB_LINK_AUTO_DELETE: 'Se desvinculó una cuenta de X-Lab',
  ANALYTICAL_RESULTS_CAPTURED: 'Capturó resultados',
  ANALYTICAL_NO_DATA_REGISTERED: 'Registró un mes sin datos',
  ANALYTICAL_CAPTURE_WINDOW_SET: 'Definió el periodo de captura',
  ANALYTICAL_CAPTURE_EXTENSION_OPENED: 'Abrió una captura extraordinaria',
  ANALYTICAL_CAPTURE_EXTENSION_ENDED: 'Terminó una captura extraordinaria',
};

/** Qué se tocó, del nombre más específico al más general. */
const THINGS: Array<[string, string]> = [
  ['HELPDESK_ASSET_DOCUMENT', 'un documento de activo'],
  ['HELPDESK_ASSET_COMPONENT', 'un componente de activo'],
  ['HELPDESK_ASSET', 'un activo'],
  ['HELPDESK_LIFECYCLE_EVENT', 'un evento del expediente de un activo'],
  ['HELPDESK_HANDOVER', 'un acta de entrega-recepción'],
  ['HELPDESK_MAINTENANCE_PROGRAM', 'el programa de mantenimiento'],
  ['HELPDESK_MAINTENANCE_PLAN', 'un plan de mantenimiento'],
  ['HELPDESK_MY_TICKET', 'una solicitud de soporte'],
  ['HELPDESK_TICKET', 'una solicitud de soporte'],
  ['HELPDESK_CATALOG', 'un catálogo de Activos'],
  ['PROVIDER_DOCUMENT', 'un documento de proveedor'],
  ['PROVIDER_RECIPIENT', 'un destinatario de avisos de proveedores'],
  ['PROVIDER', 'un proveedor'],
  ['CLIENT_DOCUMENT', 'un documento de cliente'],
  ['CLIENT_RECIPIENT', 'un destinatario de avisos de clientes'],
  ['CLIENT', 'un cliente'],
  ['CLASSIFICATION', 'una clasificación'],
  ['CATEGORY', 'una categoría'],
  ['QUALITY_READING', 'una lectura'],
  ['RH_DOCUMENT', 'un documento del expediente'],
  ['RH_EMPLOYEE_ACCOUNT', 'la cuenta de un colaborador'],
  ['RH_EMPLOYEE_DOCUMENT_ACCESS', 'el acceso a documentos del expediente'],
  ['RH_EMPLOYEE', 'un colaborador'],
  ['RH_EVAL_TEMPLATE', 'un cuestionario'],
  ['RH_EVAL_QUESTIONS', 'las preguntas de un cuestionario'],
  ['RH_EVAL', 'una evaluación'],
  ['RH_COMPETENCY_EVALUATION', 'una evaluación de competencia'],
  ['RH_COMP_EVAL', 'una evaluación de competencia'],
  ['RH_SUPERVISION', 'una supervisión'],
  ['RH_ASSIGNMENT_LETTER', 'una carta de asignación de puesto'],
  ['RH_SIGNATURE_SPECIMEN', 'una firma registrada'],
  ['RH_SIGNATURE_REGISTRY', 'el registro de firmas autorizadas'],
  ['RH_AUTHORIZED_PERSONNEL', 'el listado de personal autorizado'],
  ['RH_TRAINING', 'una capacitación'],
  ['RH_CERT_TEMPLATE', 'la plantilla de constancias'],
  ['RH_INDUCTION_SIGNATURE_SHEET', 'la hoja de firmas de inducción'],
  ['RH_INDUCTION_READING_DOCUMENT', 'un documento de inducción'],
  ['RH_INDUCTION', 'una inducción'],
  ['RH_DISCIPLINE', 'una disciplina'],
  ['RH_QUESTION_BANK', 'el banco de preguntas'],
  ['ATTENDANCE_EMPLOYEE', 'los datos de asistencia de un colaborador'],
  ['ATTENDANCE_EMPLOYER', 'un patrón'],
  ['ATTENDANCE_PUNCH', 'una checada'],
  ['ATTENDANCE_PRIVACY_NOTICE', 'el aviso de privacidad'],
  ['ATTENDANCE_LABOR_RECORD', 'el registro de jornada'],
  ['ATTENDANCE_CLARIFICATION', 'una aclaración de asistencia'],
  ['ATTENDANCE_SHIFT', 'un turno'],
  ['ATTENDANCE_SCHEDULE', 'un horario'],
  ['ATTENDANCE_INCIDENT_ATTACHMENT', 'el comprobante de una incidencia'],
  ['ATTENDANCE_INCIDENT_TYPE', 'un tipo de incidencia'],
  ['ATTENDANCE_INCIDENT', 'una incidencia'],
  ['ATTENDANCE_VACATION_REQUEST', 'una solicitud de vacaciones'],
  ['ATTENDANCE_VACATION_CERTIFICATE', 'una constancia de vacaciones'],
  ['ATTENDANCE_VACATION_CALENDAR', 'días del calendario de vacaciones'],
  ['ATTENDANCE_VACATION_SEMESTER', 'un semestre de vacaciones'],
  ['ATTENDANCE_VACATION', 'vacaciones'],
  ['ATTENDANCE_FACE_PHOTO', 'una foto para el reloj'],
  ['ATTENDANCE_AGENT', 'el agente de relojes'],
  ['ANALYTICAL_FOLLOWUP_ATTACHMENT', 'un archivo del seguimiento'],
  ['ANALYTICAL_FOLLOWUP', 'un seguimiento'],
  ['ANALYTICAL_CLOSURE', 'un cierre mensual'],
  ['ANALYTICAL_ANALYTE', 'un analito'],
  ['ANALYTICAL_BRANCH_ANALYTE', 'un analito de la sucursal'],
  ['ANALYTICAL_LIMIT', 'un límite'],
  ['ANALYTICAL_AREA', 'un área'],
  ['ANALYTICAL_ANALYST', 'a un analista'],
  ['ANALYTICAL_WESTGARD_POLICY', 'la regla de Westgard'],
  ['ANALYTICAL_TREND_SETTINGS', 'los ajustes de tendencia'],
  ['ANALYTICAL_DASHBOARD', 'el tablero analítico'],
  ['ANALYTICAL_HISTORY', 'el historial analítico'],
  ['ROLE', 'un rol'],
];

/** Qué se hizo: terminación del código. */
const VERBS: Array<[string, string]> = [
  ['SENT_TO_SIGNATURE', 'Envió a firma'],
  ['SIGNATURE_CANCELLED', 'Canceló la firma de'],
  ['DELETE_DRAFT', 'Eliminó el borrador de'],
  ['DRAFT_PRELOAD', 'Preparó el borrador de'],
  ['DRAFT_REMOVED', 'Quitó el borrador de'],
  ['PDF_VIEWED', 'Consultó'],
  ['PDF', 'Descargó'],
  ['REPORT', 'Consultó'],
  ['CREATE', 'Creó'],
  ['CREATED', 'Creó'],
  ['GENERATE', 'Generó'],
  ['UPDATE', 'Editó'],
  ['UPDATED', 'Editó'],
  ['SAVE', 'Guardó'],
  ['SAVED', 'Guardó'],
  ['SET', 'Definió'],
  ['DELETE', 'Eliminó'],
  ['DELETED', 'Eliminó'],
  ['RETIRE', 'Retiró'],
  ['RETIRED', 'Retiró'],
  ['HIDE', 'Ocultó'],
  ['VOID', 'Anuló'],
  ['VIEW', 'Consultó'],
  ['VIEWED', 'Consultó'],
  ['DOWNLOAD', 'Descargó'],
  ['EXPORTED', 'Exportó'],
  ['IMPORTED', 'Importó'],
  ['UPLOAD', 'Subió'],
  ['ADDED', 'Agregó'],
  ['ADD', 'Agregó'],
  ['REPLACE', 'Reemplazó'],
  ['ASSIGN', 'Asignó'],
  ['ASSIGNED', 'Asignó'],
  ['REVOKED', 'Quitó'],
  ['ATTACH', 'Agregó'],
  ['REGISTER', 'Registró'],
  ['ISSUED', 'Emitió'],
  ['REISSUED', 'Volvió a emitir'],
  ['SUPERSEDED', 'Reemplazó'],
  ['SIGN', 'Firmó'],
  ['SIGNED', 'Firmó'],
  ['CLOSE', 'Cerró'],
  ['CLOSED', 'Cerró'],
  ['REOPENED', 'Reabrió'],
  ['AUTHORIZE', 'Autorizó'],
  ['AUTHORIZED', 'Autorizó'],
  ['REJECTED', 'Rechazó'],
  ['SUBMITTED', 'Envió'],
  ['RETURNED', 'Devolvió'],
  ['PUBLISH', 'Publicó'],
  ['REPUBLISH', 'Volvió a publicar'],
  ['CANCEL', 'Canceló'],
  ['DEACTIVATE', 'Desactivó'],
];

/** Código sin el identificador que algunos llevan al final («RH_DOCUMENT_VIEW:846»). */
export const actionKey = (action: string) => action.split(':')[0]!.toUpperCase();

/** Frase del movimiento; si el código es desconocido, se muestra tal cual en minúsculas. */
export const activityText = (action: string): string => {
  const key = actionKey(action);
  if (ACTIONS[key]) return ACTIONS[key];
  const thing = THINGS.filter(([prefix]) => key.startsWith(`${prefix}_`)).sort((a, b) => b[0].length - a[0].length)[0];
  const rest = thing && key.slice(thing[0].length + 1);
  const verb = thing && VERBS.find(([suffix]) => rest === suffix || rest?.endsWith(`_${suffix}`));
  if (thing && verb) return `${verb[1]} ${thing[1]}`;
  const plain = key.replaceAll('_', ' ').toLowerCase();
  return plain.charAt(0).toUpperCase() + plain.slice(1);
};

/** Módulo del movimiento; los de la cuenta (entrar, contraseña) no son de ninguno y van a Administración. */
export const activityModule = (log: Pick<AuditActivity, 'action' | 'module_code'>): string => {
  const key = actionKey(log.action);
  if (/^(LOGIN|LOGOUT|PASSWORD|AVATAR|USER|ROLE)(_|$)/.test(key)) return 'ADMIN';
  if (log.module_code) return log.module_code;
  if (key.startsWith('RH_')) return 'RH';
  if (key.startsWith('HELPDESK_')) return 'HELPDESK';
  if (/^(PROVIDER|CLIENT|CLASSIFICATION)_/.test(key)) return 'PROVIDERS';
  if (key.startsWith('ATTENDANCE_')) return 'ATTENDANCE';
  if (key.startsWith('ANALYTICAL_')) return 'ANALYTICAL';
  return 'QUALITY';
};

/** A qué o a quién se refiere, sin repetir. */
export const activityDetail = (log: Pick<AuditActivity, 'subject' | 'employee_name'>): string | null =>
  [...new Set([log.subject, log.employee_name].filter(Boolean))].join(' · ') || null;

const ZONE = { timeZone: 'America/Mexico_City' } as const;
const dayFormat = new Intl.DateTimeFormat('es-MX', { ...ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('es-MX', { ...ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export const timeOf = (iso: string) => timeFormat.format(new Date(iso));

/** Movimientos por día (hora de México), en el orden recibido. */
export const groupByDay = (logs: AuditActivity[]): Array<[string, AuditActivity[]]> => {
  const groups = new Map<string, AuditActivity[]>();
  for (const log of logs) {
    const text = dayFormat.format(new Date(log.accessed_at));
    const day = text.charAt(0).toUpperCase() + text.slice(1);
    groups.set(day, [...(groups.get(day) ?? []), log]);
  }
  return [...groups.entries()];
};
