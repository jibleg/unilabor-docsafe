import pool from '../../../config/db';
import { notFound } from '../attendance-errors';
import { rankBySeniority, type VacationRequestKind } from '../engine/vacation-rules';
import { POSITION_LABEL_SQL, PRIMARY_POSITION_JOIN } from './context.service';
import { evaluateEmployeeDraft } from './context.service';
import { KIND_LABELS } from './requests.service';
import { getEmployeeAllotment, type AllotmentStatus } from './semesters.service';

/** Bandeja de RH y detalle de una solicitud (con el orden de preferencia por antiguedad). */

export type RequestStatus = 'submitted' | 'approved' | 'partially_approved' | 'rejected' | 'cancelled' | 'applied';

export interface RequestListItem {
  id: number;
  folio: string | null;
  kind: VacationRequestKind | 'collective';
  kind_label: string;
  status: RequestStatus;
  employee: { id: number; full_name: string; employee_code: string; position: string | null; branch_name: string | null; hire_date: string | null };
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
  /** RH ya resolvio algunos dias y otros siguen pendientes (la solicitud sigue abierta). */
  partially_resolved: boolean;
  waiting_days: number;
}

export interface ListRequestsFilter {
  semester_id?: number | undefined;
  status?: RequestStatus[] | undefined;
  kind?: VacationRequestKind[] | undefined;
  branch_id?: number | undefined;
  employee_id?: number | undefined;
  search?: string | undefined;
  /** Sin orden: por resolver primero y en orden de llegada. */
  sort?: RequestSort | undefined;
  page: number;
  limit: number;
}

export type RequestSort = 'name_asc' | 'name_desc' | 'seniority_asc' | 'seniority_desc';

/** Mayor antiguedad = ingreso mas antiguo; sin fecha de ingreso siempre al final. */
export const REQUEST_ORDER_BY: Record<RequestSort | 'default', string> = {
  default: "(r.status = 'submitted') DESC, r.submitted_at ASC, r.id ASC",
  name_asc: 'public.f_unaccent(e.full_name) ASC, r.submitted_at ASC, r.id ASC',
  name_desc: 'public.f_unaccent(e.full_name) DESC, r.submitted_at ASC, r.id ASC',
  seniority_asc: 'e.hire_date DESC NULLS LAST, public.f_unaccent(e.full_name) ASC, r.submitted_at ASC, r.id ASC',
  seniority_desc: 'e.hire_date ASC NULLS LAST, public.f_unaccent(e.full_name) ASC, r.submitted_at ASC, r.id ASC',
};

interface ListRow {
  id: string; folio: string | null; kind: VacationRequestKind | 'collective'; status: RequestStatus; employee_id: string;
  full_name: string; employee_code: string; position: string | null; branch_name: string | null; hire_date: string | null;
  semester_id: string | null; submitted_at: Date; resolved_at: Date | null; first_day: string | null; last_day: string | null;
  requested_days: number; approved_days: number | null; is_extemporaneous: boolean; window_tier: 1 | 2 | null;
  is_privileged: boolean; captured_on_behalf: boolean; warnings: number; waiting_days: number; partially_resolved: boolean;
}

const toItem = (row: ListRow): RequestListItem => ({
  id: Number(row.id),
  folio: row.folio,
  kind: row.kind,
  kind_label: KIND_LABELS[row.kind],
  status: row.status,
  employee: {
    id: Number(row.employee_id), full_name: row.full_name, employee_code: row.employee_code, position: row.position,
    branch_name: row.branch_name, hire_date: row.hire_date,
  },
  semester_id: row.semester_id === null ? null : Number(row.semester_id),
  submitted_at: row.submitted_at.toISOString(),
  resolved_at: row.resolved_at ? row.resolved_at.toISOString() : null,
  first_day: row.first_day,
  last_day: row.last_day,
  requested_days: row.requested_days,
  approved_days: row.approved_days,
  is_extemporaneous: row.is_extemporaneous,
  window_tier: row.window_tier,
  is_privileged: row.is_privileged,
  captured_on_behalf: row.captured_on_behalf,
  warnings: row.warnings,
  waiting_days: row.waiting_days,
  partially_resolved: row.partially_resolved,
});

const SELECT_LIST = `
  SELECT r.id::text, r.folio, r.kind, r.status, r.employee_id::text, e.full_name, e.employee_code, ${POSITION_LABEL_SQL} AS position,
         u.name AS branch_name, e.hire_date::text AS hire_date, r.semester_id::text, r.submitted_at, r.resolved_at,
         (SELECT MIN(d.day_date)::text FROM attendance.vacation_request_days d WHERE d.request_id = r.id) AS first_day,
         (SELECT MAX(d.day_date)::text FROM attendance.vacation_request_days d WHERE d.request_id = r.id) AS last_day,
         r.requested_days::float8, r.approved_days::float8, r.is_extemporaneous, r.window_tier, r.is_privileged, r.captured_on_behalf,
         COALESCE(jsonb_array_length(r.evaluation -> 'warnings'), 0)::int AS warnings,
         CASE WHEN r.status = 'submitted' THEN (CURRENT_DATE - r.submitted_at::date) ELSE 0 END::int AS waiting_days,
         (r.status = 'submitted' AND EXISTS (SELECT 1 FROM attendance.vacation_request_days d
                                              WHERE d.request_id = r.id AND d.decision <> 'pending')) AS partially_resolved
    FROM attendance.vacation_requests r
    JOIN public.employees e ON e.id = r.employee_id
    ${PRIMARY_POSITION_JOIN}
    LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id`;

export const listRequests = async (filter: ListRequestsFilter) => {
  const params: unknown[] = [];
  const where: string[] = ["r.kind <> 'collective'"];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.semester_id) add('r.semester_id = ?', filter.semester_id);
  if (filter.status?.length) add('r.status = ANY(?::text[])', filter.status);
  if (filter.kind?.length) add('r.kind = ANY(?::text[])', filter.kind);
  if (filter.branch_id) add('e.branch_id = ?', filter.branch_id);
  if (filter.employee_id) add('r.employee_id = ?', filter.employee_id);
  if (filter.search) {
    params.push(`%${filter.search.replace(/[%_\\]/g, '\\$&')}%`);
    where.push(`(public.f_unaccent(e.full_name) LIKE public.f_unaccent($${params.length}) OR public.f_unaccent(e.employee_code) LIKE public.f_unaccent($${params.length}) OR public.f_unaccent(r.folio) LIKE public.f_unaccent($${params.length}))`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = await pool.query<{ count: string }>(
    `SELECT COUNT(*) FROM attendance.vacation_requests r JOIN public.employees e ON e.id = r.employee_id ${whereSql}`,
    params,
  );
  params.push(filter.limit, (filter.page - 1) * filter.limit);
  const { rows } = await pool.query<ListRow>(
    `${SELECT_LIST} ${whereSql}
      ORDER BY ${REQUEST_ORDER_BY[filter.sort ?? 'default']}
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  const count = Number(total.rows[0]?.count ?? 0);
  return {
    data: rows.map(toItem),
    pagination: { page: filter.page, limit: filter.limit, total: count, pages: Math.max(1, Math.ceil(count / filter.limit)) },
  };
};

export interface RequestDayView {
  date: string;
  operation: 'add' | 'remove';
  working: boolean;
  decision: 'pending' | 'approved' | 'rejected';
}

export interface CompetitorView {
  request_id: number;
  folio: string | null;
  employee_name: string;
  hire_date: string | null;
  submitted_at: string;
  /** 1 = 1.a subventana (antiguedad), 2 = 2.a (fecha de solicitud), 3 = fuera de la ventana. */
  tier: 1 | 2 | 3;
  status: RequestStatus;
  overlap_days: string[];
  rank: number;
  tie: boolean;
  is_current: boolean;
}

export interface RequestDetail extends RequestListItem {
  reason: string | null;
  resolution_notes: string | null;
  resolved_by_name: string | null;
  submitted_by_name: string | null;
  advance_authorized: boolean;
  has_signature: boolean;
  substitute: { id: number; full_name: string } | null;
  parent: { id: number; folio: string | null } | null;
  days: RequestDayView[];
  /** Avisos al enviar. */
  submitted_warnings: string[];
  /** Avisos con la situacion de hoy (solo si esta por resolver). */
  current_warnings: string[];
  allotment: AllotmentStatus | null;
  competitors: CompetitorView[];
  same_role: Record<string, string[]>;
}

export const getRequestDetail = async (id: number): Promise<RequestDetail> => {
  const { rows } = await pool.query<ListRow & {
    reason: string | null; resolution_notes: string | null; resolved_by_name: string | null; submitted_by_name: string | null;
    advance_authorized: boolean; has_signature: boolean; substitute_id: string | null; substitute_name: string | null;
    parent_id: string | null; parent_folio: string | null; evaluation: { warnings?: string[]; same_role?: Record<string, string[]> } | null;
  }>(
    `${SELECT_LIST.replace('FROM attendance.vacation_requests r', `,
         r.reason, r.resolution_notes, ru.full_name AS resolved_by_name, su.full_name AS submitted_by_name, r.advance_authorized,
         (r.employee_signature_path IS NOT NULL) AS has_signature, r.substitute_employee_id::text AS substitute_id,
         se.full_name AS substitute_name, r.parent_request_id::text AS parent_id, pr.folio AS parent_folio, r.evaluation
    FROM attendance.vacation_requests r`)}
      LEFT JOIN public.users ru ON ru.id = r.resolved_by_user_id
      LEFT JOIN public.users su ON su.id = r.submitted_by_user_id
      LEFT JOIN public.employees se ON se.id = r.substitute_employee_id
      LEFT JOIN attendance.vacation_requests pr ON pr.id = r.parent_request_id
     WHERE r.id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) return notFound('Solicitud no encontrada.');
  const item = toItem(row);
  const dayRows = await pool.query<{ day_date: string; operation: 'add' | 'remove'; is_working_day: boolean; decision: RequestDayView['decision'] }>(
    'SELECT day_date::text, operation, is_working_day, decision FROM attendance.vacation_request_days WHERE request_id = $1 ORDER BY day_date, operation',
    [id],
  );
  const days = dayRows.rows.map((day) => ({ date: day.day_date, operation: day.operation, working: day.is_working_day, decision: day.decision }));

  let currentWarnings: string[] = [];
  let sameRole: Record<string, string[]> = row.evaluation?.same_role ?? {};
  if (item.status === 'submitted' && item.kind !== 'collective' && item.kind !== 'authority_move' && item.kind !== 'direct_assignment') {
    try {
      const context = await evaluateEmployeeDraft({
        employeeId: item.employee.id,
        kind: item.kind,
        // Solo lo que falta resolver: los dias ya autorizados son vacaciones vigentes.
        addDays: days.filter((day) => day.operation === 'add' && day.decision === 'pending').map((day) => day.date),
        removeDays: days.filter((day) => day.operation === 'remove' && day.decision === 'pending').map((day) => day.date),
        excludeRequestId: id,
      });
      currentWarnings = [...context.evaluation.errors, ...context.evaluation.warnings];
      sameRole = context.same_role;
    } catch (error) {
      console.error('[vacaciones] reevaluacion de la solicitud:', error);
    }
  }
  const allotment = item.semester_id ? await getEmployeeAllotment(item.semester_id, item.employee.id).catch(() => null) : null;
  return {
    ...item,
    reason: row.reason,
    resolution_notes: row.resolution_notes,
    resolved_by_name: row.resolved_by_name,
    submitted_by_name: row.submitted_by_name,
    advance_authorized: row.advance_authorized,
    has_signature: row.has_signature,
    substitute: row.substitute_id ? { id: Number(row.substitute_id), full_name: row.substitute_name ?? '' } : null,
    parent: row.parent_id ? { id: Number(row.parent_id), folio: row.parent_folio } : null,
    days,
    submitted_warnings: row.evaluation?.warnings ?? [],
    current_warnings: currentWarnings,
    allotment,
    competitors: await loadCompetitors(item, days),
    same_role: sameRole,
  };
};

/**
 * Solicitudes de personas con el mismo puesto principal (en todas las
 * sucursales) que se cruzan en fechas (por resolver o ya aprobadas), ordenadas
 * por preferencia: 1.a subventana por antiguedad, 2.a por fecha de solicitud,
 * extemporaneas al final.
 */
const loadCompetitors = async (item: RequestListItem, days: RequestDayView[]): Promise<CompetitorView[]> => {
  const addDates = days.filter((day) => day.operation === 'add').map((day) => day.date);
  if (addDates.length === 0) return [];
  const { rows } = await pool.query<{
    request_id: string; folio: string | null; employee_id: string; full_name: string;
    hire_date: string | null; submitted_at: Date; window_tier: 1 | 2 | null; status: RequestStatus; overlap: string[];
  }>(
    `SELECT r.id::text AS request_id, r.folio, r.employee_id::text, e.full_name, e.hire_date::text AS hire_date,
            r.submitted_at, r.window_tier, r.status,
            ARRAY(SELECT d.day_date::text FROM attendance.vacation_request_days d
                   WHERE d.request_id = r.id AND d.operation = 'add' AND d.day_date = ANY($2::date[])
                     AND (d.decision = 'approved' OR (r.status = 'submitted' AND d.decision = 'pending')) ORDER BY d.day_date) AS overlap
       FROM attendance.vacation_requests r
       JOIN public.employees e ON e.id = r.employee_id AND e.is_active
      WHERE r.status IN ('submitted', 'approved', 'partially_approved', 'applied') AND r.kind <> 'collective'
        AND e.primary_position_id = (SELECT primary_position_id FROM public.employees WHERE id = $1)
        AND EXISTS (SELECT 1 FROM attendance.vacation_request_days d
                     WHERE d.request_id = r.id AND d.operation = 'add' AND d.day_date = ANY($2::date[])
                       AND (d.decision = 'approved' OR (r.status = 'submitted' AND d.decision = 'pending')))`,
    [item.employee.id, addDates],
  );
  const sameRole = rows.filter((row) => row.overlap.length > 0);
  if (sameRole.length <= 1) return [];
  const ranked = rankBySeniority(
    sameRole.map((row) => ({
      requestId: Number(row.request_id),
      employeeId: Number(row.employee_id),
      hireDate: row.hire_date,
      submittedAt: row.submitted_at.toISOString(),
      tier: row.window_tier ?? 3,
    })),
  );
  const byId = new Map(sameRole.map((row) => [Number(row.request_id), row]));
  return ranked.map((candidate) => {
    const row = byId.get(candidate.requestId)!;
    return {
      request_id: candidate.requestId,
      folio: row.folio,
      employee_name: row.full_name,
      hire_date: row.hire_date,
      submitted_at: candidate.submittedAt,
      tier: candidate.tier,
      status: row.status,
      overlap_days: row.overlap,
      rank: candidate.rank,
      tie: candidate.tie,
      is_current: candidate.requestId === item.id,
    };
  });
};
