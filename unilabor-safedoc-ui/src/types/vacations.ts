// Tipos de la gestion de vacaciones (tablero de RH y Mis vacaciones).

import type { MyPrivacy, PrivacyNotice } from '../api/service.api-attendance-privacy';

export type VacationKind = 'request' | 'privileged_change' | 'force_majeure' | 'authority_move' | 'direct_assignment' | 'collective';
export type VacationStatus = 'submitted' | 'approved' | 'partially_approved' | 'rejected' | 'cancelled' | 'applied';
/** dg_blocked: bloqueo por instruccion del Director General (sin privilegio no se piden; con privilegio, RH o el DG deciden). */
export type MarkKind = 'collective' | 'blocked' | 'position_blocked' | 'evaluation' | 'dg_blocked';
export type WindowStatus = 'draft' | 'open' | 'closed';
export type DefaultWorkdays = 'mon_sat' | 'mon_fri';

export interface Semester {
  id: number;
  year: number;
  half: 1 | 2;
  label: string;
  start_date: string;
  end_date: string;
  share_percent: number;
  /** 1.a subventana: prioridad por antiguedad. */
  window_opens_on: string | null;
  window_closes_on: string | null;
  /** 2.a subventana: prioridad por fecha de solicitud. */
  window2_opens_on: string | null;
  window2_closes_on: string | null;
  window_status: WindowStatus;
  window_published_at: string | null;
  window_closed_at: string | null;
  collective_applied_at: string | null;
  notes: string | null;
  window_open_today: boolean;
  window_tier_today: 1 | 2 | null;
}

export interface Allotment {
  allotment_id: number | null;
  employee_id: number;
  eligible: boolean;
  seniority_years: number;
  annual_entitlement: number;
  /** Cupo para elegir: el de ley o el libre fijado por RH, sin los días colectivos (van aparte). */
  quota_days: number;
  /** Libre del semestre fijado por RH (ya sin días colectivos); null = cálculo normal. */
  fixed_free_days: number | null;
  fixed_reason: string | null;
  carried_in_days: number;
  adjustment_days: number;
  adjustment_reason: string | null;
  /** Días que RH movió entre los semestres del año: + entran, − salen. */
  transfer_days: number;
  used_days: number;
  pending_days: number;
  /** Días colectivos (Semana Santa…) que le descuentan (aplicados o no), aparte del cupo. */
  collective_days: number;
  available_days: number;
}

export interface GridMark {
  kind: MarkKind;
  label: string;
  positionKeys: string[] | null;
  branchIds: number[] | null;
}

export interface GridDay {
  date: string;
  holiday: string | null;
  adjacent: string | null;
  marks: GridMark[];
}

export interface CalendarMarkRow extends GridMark {
  id: number;
  date: string;
  is_active: boolean;
  /** Solo dias colectivos: false = descanso otorgado por el DG, no descuenta vacaciones. */
  deductsVacation: boolean;
  updated_at: string;
}

export interface DraftDay {
  date: string;
  operation: 'add' | 'remove';
  working: boolean;
  notes: string[];
}

export interface DraftEvaluation {
  errors: string[];
  warnings: string[];
  days: DraftDay[];
  add_working_days: number;
  remove_working_days: number;
  net_days: number;
  extemporaneous: boolean;
  allotment: Allotment;
  privileged: boolean;
  semester: Semester;
  same_role?: Record<string, string[]>;
}

export interface RequestEmployee {
  id: number;
  full_name: string;
  employee_code: string;
  position: string | null;
  branch_name: string | null;
  hire_date: string | null;
}

export interface VacationRequestItem {
  id: number;
  folio: string | null;
  kind: VacationKind;
  kind_label: string;
  status: VacationStatus;
  employee: RequestEmployee;
  semester_id: number | null;
  submitted_at: string;
  resolved_at: string | null;
  first_day: string | null;
  last_day: string | null;
  requested_days: number;
  approved_days: number | null;
  is_extemporaneous: boolean;
  /** Subventana en que se envio: 1 (antiguedad), 2 (fecha de solicitud) o null. */
  window_tier: 1 | 2 | null;
  is_privileged: boolean;
  captured_on_behalf: boolean;
  warnings: number;
  waiting_days: number;
  /** RH ya resolvio algunos dias y otros siguen pendientes (la solicitud sigue abierta). */
  partially_resolved?: boolean;
}

export interface Competitor {
  request_id: number;
  folio: string | null;
  employee_name: string;
  hire_date: string | null;
  submitted_at: string;
  /** 1 = 1.a subventana (antiguedad), 2 = 2.a (fecha de solicitud), 3 = fuera de la ventana. */
  tier: 1 | 2 | 3;
  status: VacationStatus;
  overlap_days: string[];
  rank: number;
  tie: boolean;
  is_current: boolean;
}

export interface VacationRequestDetail extends VacationRequestItem {
  reason: string | null;
  resolution_notes: string | null;
  resolved_by_name: string | null;
  submitted_by_name: string | null;
  advance_authorized: boolean;
  has_signature: boolean;
  substitute: { id: number; full_name: string } | null;
  parent: { id: number; folio: string | null } | null;
  days: Array<{ date: string; operation: 'add' | 'remove'; working: boolean; decision: 'pending' | 'approved' | 'rejected' }>;
  submitted_warnings: string[];
  current_warnings: string[];
  allotment: Allotment | null;
  competitors: Competitor[];
  same_role: Record<string, string[]>;
}

export interface PersonOnLeave {
  employee_id: number;
  full_name: string;
  branch_name: string | null;
  position: string | null;
  start_date: string;
  end_date: string;
  type: 'vacation' | 'company_rest';
}

export interface DashboardSummary {
  today: string;
  semester_id: number;
  on_leave_today: PersonOnLeave[];
  on_leave_next7: number;
  pending_requests: number;
  oldest_pending_days: number;
  pending_by_kind: Record<string, number>;
  totals: { eligible: number; quota: number; used: number; pending: number; available: number };
  without_request: number;
  art81_overdue: Array<{ employee_id: number; full_name: string; anniversary: string; pending_days: number }>;
  unscheduled: UnscheduledEmployee[];
  readiness: {
    active_employees: number;
    without_hire_date: number;
    without_primary_position: number;
    without_schedule: number;
    /** Supuesto para quien no tiene turno (Parámetros › Días laborables sin turno). */
    default_workdays: DefaultWorkdays;
    holidays_in_semester: number;
    collective_days: number;
    collective_applied: boolean;
    window_status: WindowStatus;
    calendar_signed: boolean;
  };
}

export interface EmployeeSemesterRow extends Omit<Allotment, 'allotment_id' | 'adjustment_reason'> {
  full_name: string;
  employee_code: string;
  branch_id: number | null;
  branch_name: string | null;
  position: string | null;
  primary_position_id: number | null;
  hire_date: string | null;
  has_schedule: boolean;
  /** Cupo proyectado: RH aun no abre la ventana del semestre. */
  projected: boolean;
  /** Saldo del año del semestre (cada año inicia en 0). */
  year_balance: number;
  requests: number;
  privileged: boolean;
}

/** Con derecho y dias del cupo sin programar en el semestre. */
export interface UnscheduledEmployee {
  employee_id: number;
  full_name: string;
  position: string | null;
  branch_name: string | null;
  available_days: number;
  has_request: boolean;
}

/** Semestre dentro del resumen del año. */
export interface YearSemesterSummary {
  semester_id: number | null;
  half: 1 | 2;
  label: string;
  window_status: WindowStatus | null;
  projected: boolean;
  eligible: boolean;
  seniority_years: number;
  annual_entitlement: number;
  quota_days: number;
  carried_in_days: number;
  adjustment_days: number;
  transfer_days: number;
  used_days: number;
  pending_days: number;
  /** Días colectivos (Semana Santa…) que descuentan y RH aún no aplica: ya restados del libre. */
  collective_days: number;
  available_days: number;
}

/** Saldo de vacaciones de un año (cada año inicia en 0). */
export interface YearSummary {
  year: number;
  semesters: YearSemesterSummary[];
  total_days: number;
  used_days: number;
  pending_days: number;
  /** Días colectivos (Semana Santa…) que descuentan y RH aún no aplica: ya restados del libre. */
  collective_days: number;
  available_days: number;
}

/** Puesto del catalogo (para el puesto principal, bloqueos y cupos). */
export interface PositionOption {
  id: number;
  key: string;
  label: string;
  employees: number;
}

/** Tarjeta de días: una casilla por día del cupo del colaborador. */
export type DayCardStatus = 'used' | 'scheduled' | 'pending';

export interface DayCardDay {
  date: string;
  status: DayCardStatus;
  amount: number;
  folio: string | null;
  request_id: number | null;
}

export interface DayCardSemester {
  half: 1 | 2;
  label: string;
  projected: boolean;
  eligible: boolean;
  annual_entitlement: number;
  quota_days: number;
  /** Días colectivos que le descuentan, aparte del cupo. */
  collective_days: number;
  carried_in_days: number;
  adjustment_days: number;
  transfer_days: number;
  used_days: number;
  pending_days: number;
  available_days: number;
  days: DayCardDay[];
}

export interface DayCardRow {
  employee_id: number;
  full_name: string;
  employee_code: string;
  hire_date: string | null;
  branch_name: string | null;
  position: string | null;
  semesters: DayCardSemester[];
  year_used: number;
  year_available: number;
}

export interface Paged<T> {
  data: T[];
  pagination: { page: number; limit: number; total: number; pages: number };
}

export interface CalendarPerson {
  employee_id: number;
  full_name: string;
  branch_name: string | null;
  position: string | null;
  status: 'approved' | 'pending' | 'collective';
  /** null = sin fecha de ingreso capturada. */
  hire_date: string | null;
  /** Solicitud que origina el dia; null en colectivos y en vacaciones capturadas sin solicitud. */
  request_id: number | null;
  folio: string | null;
}

export interface SemesterCalendarView {
  days: GridDay[];
  people: Record<string, CalendarPerson[]>;
  over_quota: Record<string, string[]>;
}

export interface LegalPeriod {
  id: number;
  seniority_year: number;
  period_start_date: string;
  period_due_date: string;
  days_entitled: number;
  days_adjustment: number;
  adjustment_reason: string | null;
  days_taken: number;
  expired: boolean;
  balance: number;
}

export interface VacationIncident {
  id: number;
  start_date: string;
  end_date: string;
  days: number | null;
  type: 'vacation' | 'company_rest';
  folio: string | null;
  kind: string | null;
  status: string;
  notes: string | null;
}

export interface EmployeeProfile {
  id: number;
  full_name: string;
  employee_code: string;
  hire_date: string | null;
  branch_id: number | null;
  branch_name: string | null;
  position: string | null;
  primary_position_id: number | null;
  position_key: string | null;
  is_active: boolean;
}

/** Días de cupo que RH movió entre los dos semestres del mismo año. */
export interface AllotmentTransfer {
  id: number;
  employee_id: number;
  year: number;
  from_semester_id: number;
  from_label: string;
  to_semester_id: number;
  to_label: string;
  days: number;
  reason: string;
  created_by_name: string | null;
  created_at: string;
  cancelled_at: string | null;
  cancelled_by_name: string | null;
  cancel_reason: string | null;
}

/** Qué pasa con un día colectivo para el colaborador. */
export type CollectiveOutcome = 'deducts' | 'granted' | 'no_seniority' | 'not_working';

export interface EmployeeCollectiveYear {
  year: number;
  days: Array<{ date: string; label: string; half: 1 | 2; outcome: CollectiveOutcome; applied: boolean }>;
  /** Días colectivos que descuentan de sus vacaciones del año. */
  deducted_days: number;
  /** De esos, los que RH aún no aplica, por semestre. */
  pending_by_half: { 1: number; 2: number };
}

export interface EmployeeVacationFile {
  profile: EmployeeProfile;
  legal: { hire_date: string | null; periods: LegalPeriod[]; balance: { entitled: number; adjustment: number; taken: number; balance: number } };
  years: YearSummary[];
  current_year: number;
  privileged: boolean;
  privilege: { id: number; reason: string; valid_until: string | null; granted_at: string } | null;
  allotments: Array<Allotment & { semester_id: number; label: string; start_date: string; end_date: string }>;
  /** Días que RH movió entre semestres (vigentes y cancelados). */
  transfers: AllotmentTransfer[];
  /** Días colectivos (Semana Santa…) de los años vigentes y si descuentan de sus vacaciones. */
  collective: EmployeeCollectiveYear[];
  requests: VacationRequestItem[];
  incidents: VacationIncident[];
  notices: Array<{ id: number; kind: string; title: string; created_at: string; delivered_at: string | null; read_at: string | null; email_sent_at: string | null }>;
}

export interface VacationDocument {
  id: number;
  semester_id: number;
  doc_type: 'calendar' | 'addendum';
  sequence: number;
  folio: string;
  status: 'in_signature' | 'signed' | 'cancelled';
  director: { id: number; full_name: string };
  requested_by_name: string | null;
  requested_at: string;
  signed_at: string | null;
  signed_on_behalf: boolean;
  cancelled_at: string | null;
  cancel_reason: string | null;
  vacations: number;
  changes: number;
}

export interface Privilege {
  id: number;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  reason: string;
  valid_until: string | null;
  granted_by_name: string | null;
  granted_at: string;
}

export interface PositionQuota {
  id: number;
  position_key: string;
  max_simultaneous: number;
  updated_at: string;
}

export interface AccountingReport {
  id: number;
  period_from: string;
  period_to: string;
  rows: number;
  generated_by_name: string | null;
  generated_at: string;
  sent_at: string | null;
  sent_to: string | null;
  sent_by_name: string | null;
}

export interface VacationNotice {
  id: number;
  kind: string;
  title: string;
  body: string;
  request_id: number | null;
  created_at: string;
  delivered_at: string | null;
  read_at: string | null;
}

export interface MyVacationsOverview {
  today: string;
  profile: EmployeeProfile;
  /** Saldo por año, del arranque al vigente (cada año inicia en 0). */
  year_summaries: { current_year: number; years: YearSummary[] };
  hire_date: string | null;
  privileged: boolean;
  semesters: Array<{ semester: Semester; allotment: Allotment | null }>;
  requests: VacationRequestItem[];
  incidents: VacationIncident[];
  unread_notices: number;
  /** Aviso de privacidad por firmar; con `enforced` no se puede solicitar hasta firmarlo. */
  pending_privacy_notice: PrivacyNotice | null;
  privacy: MyPrivacy;
}

export interface MyCalendar {
  semester: Semester;
  days: GridDay[];
  approved: string[];
  collective: string[];
  pending: string[];
  /** Descansos y festivos según su horario: elegirlos no gasta cupo. */
  rest_days?: string[];
  /** Límite de colaboradores por día (max 0 = sin límite): fechas llenas según lo que cuenta la regla y, si solo cuentan los autorizados, fechas que se llenan con las solicitudes por resolver. */
  daily_limit: { max: number; action: 'block' | 'warn'; full_days: string[]; requested_days: string[] };
}
