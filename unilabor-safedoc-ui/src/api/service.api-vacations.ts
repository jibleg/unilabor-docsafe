import api from './axios';
import type { VacationImportItem, VacationImportPayload, VacationImportPreview, VacationImportResult } from '../types/vacationImport';
import type {
  AllotmentTransfer,
  DayCardRow,
  AccountingReport,
  CalendarMarkRow,
  DashboardSummary,
  DraftEvaluation,
  EmployeeSemesterRow,
  EmployeeVacationFile,
  GridDay,
  MarkKind,
  MyCalendar,
  MyVacationsOverview,
  Paged,
  PositionOption,
  PositionQuota,
  Privilege,
  Semester,
  SemesterCalendarView,
  UnscheduledEmployee,
  VacationDocument,
  VacationNotice,
  VacationRequestDetail,
  VacationRequestItem,
} from '../types/vacations';

// Cliente de la gestion de vacaciones: tablero de RH (/attendance/vacation-mgmt) y Mis vacaciones (/my/vacations).

const BASE = '/attendance/vacation-mgmt';

const clean = (params: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== '' && value !== null));

// --- Tablero de RH -------------------------------------------------------------

export const listSemesters = async (): Promise<Semester[]> => (await api.get(`${BASE}/semesters`)).data;
export const createSemester = async (year: number, half: 1 | 2): Promise<Semester> => (await api.post(`${BASE}/semesters`, { year, half })).data;
export const saveWindow = async (
  id: number,
  body: { window_opens_on: string; window_closes_on: string; window2_opens_on: string | null; window2_closes_on: string | null; share_percent?: number; notes?: string },
) =>
  (await api.put(`${BASE}/semesters/${id}/window`, body)).data as Semester;
export const openWindow = async (id: number) => (await api.post(`${BASE}/semesters/${id}/open`)).data as { semester: Semester; notified: number };
export const closeWindow = async (id: number) => (await api.post(`${BASE}/semesters/${id}/close`)).data as Semester;
export const remindWindow = async (id: number) => (await api.post(`${BASE}/semesters/${id}/remind`)).data as { notified: number };
/** Con derecho y dias del cupo sin programar en el semestre (RH los asigna al cerrar la ventana). */
export const listUnscheduled = async (id: number): Promise<UnscheduledEmployee[]> => (await api.get(`${BASE}/semesters/${id}/unscheduled`)).data;
/** «Calcular vacaciones» del año: crea sus dos semestres (si faltan) y calcula derecho y cupo de cada colaborador. */
export const calculateYearVacations = async (year: number) =>
  (await api.post(`${BASE}/years/calculate`, { year })).data as {
    year: number; semesters: Array<{ id: number; label: string }>; employees: number; eligible: number;
  };
export const applyCollective = async (id: number) =>
  (await api.post(`${BASE}/semesters/${id}/collective`)).data as { employees: number; vacation_days: number; company_rest_days: number; granted_days: number; skipped_existing: number };
export const adjustAllotment = async (id: number, adjustment: number, reason: string) => (await api.post(`${BASE}/allotments/${id}/adjust`, { adjustment, reason })).data;
/** Mueve días del cupo entre los dos semestres vigentes del mismo año (sin tope). */
export const createAllotmentTransfer = async (body: { employee_id: number; from_semester_id: number; to_semester_id: number; days: number; reason: string }) =>
  (await api.post(`${BASE}/allotment-transfers`, body)).data as AllotmentTransfer;
export const cancelAllotmentTransfer = async (id: number, reason: string) =>
  (await api.post(`${BASE}/allotment-transfers/${id}/cancel`, { reason })).data as AllotmentTransfer;

export const getSummary = async (semesterId: number, branchId?: string): Promise<DashboardSummary> =>
  (await api.get(`${BASE}/summary`, { params: clean({ semester_id: semesterId, branch_id: branchId }) })).data;

export const listEmployees = async (params: {
  semester_id: number; branch_id?: string; search?: string; only_missing_data?: boolean; only_without_request?: boolean; page: number; limit: number;
}): Promise<Paged<EmployeeSemesterRow> & { computed: boolean }> => (await api.get(`${BASE}/employees`, { params: clean(params) })).data;

/** Tarjeta de días del año (vista horizontal), con los mismos filtros y paginación que «Colaboradores». */
export const listDayCards = async (params: {
  semester_id: number; branch_id?: string; search?: string; only_missing_data?: boolean; page: number; limit: number;
}): Promise<Paged<DayCardRow> & { year: number }> => (await api.get(`${BASE}/day-cards`, { params: clean(params) })).data;

export const getEmployeeFile = async (employeeId: number): Promise<EmployeeVacationFile> => (await api.get(`${BASE}/employees/${employeeId}`)).data;

export const getCalendar = async (semesterId: number, branchId?: string, positionKey?: string): Promise<SemesterCalendarView> =>
  (await api.get(`${BASE}/calendar`, { params: clean({ semester_id: semesterId, branch_id: branchId, position_key: positionKey }) })).data;

export type RequestSort = 'name_asc' | 'name_desc' | 'seniority_asc' | 'seniority_desc';

export const listRequests = async (params: {
  semester_id?: number; status?: string; kind?: string; branch_id?: string; search?: string; employee_id?: number; sort?: RequestSort; page: number; limit: number;
}): Promise<Paged<VacationRequestItem>> => (await api.get(`${BASE}/requests`, { params: clean(params) })).data;

export const getRequest = async (id: number): Promise<VacationRequestDetail> => (await api.get(`${BASE}/requests/${id}`)).data;

export const resolveRequest = async (
  id: number,
  body: { decisions: Array<{ date: string; operation: 'add' | 'remove'; approve: boolean }>; notes?: string; advance: boolean },
) => (await api.post(`${BASE}/requests/${id}/resolve`, body)).data as { status: string; approved_days: number; pending_days: number; warnings: string[] };

export const previewForEmployee = async (body: { employee_id: number; kind: string; add_days: string[]; remove_days: string[] }): Promise<DraftEvaluation> =>
  (await api.post(`${BASE}/preview`, body)).data;

export const submitOnBehalf = async (body: {
  employee_id: number; kind: 'request' | 'privileged_change' | 'force_majeure'; add_days: string[]; remove_days: string[]; reason?: string; signature?: string;
}) => (await api.post(`${BASE}/requests`, body)).data as { id: number; folio: string; warnings: string[] };

export const applyAuthority = async (body: {
  employee_id: number; kind: 'authority_move' | 'direct_assignment'; add_days: string[]; remove_days: string[]; reason: string;
}) => (await api.post(`${BASE}/authority`, body)).data as { id: number; folio: string; warnings: string[] };

export const listCalendarDays = async (from: string, to: string): Promise<{ marks: CalendarMarkRow[]; grid: GridDay[] }> =>
  (await api.get(`${BASE}/calendar-days`, { params: { from, to } })).data;
export const createCalendarDays = async (body: {
  day_date: string; end_date?: string; kind: MarkKind; label: string; position_keys?: string[]; branch_ids?: number[]; deducts_vacation?: boolean;
}) => (await api.post(`${BASE}/calendar-days`, body)).data as CalendarMarkRow[];
export const retireCalendarDay = async (id: number) => (await api.post(`${BASE}/calendar-days/${id}/retire`)).data;
/** Dias colectivos: descuentan vacaciones (true) o son descanso otorgado por el DG (false). */
export const setCollectiveDeduction = async (ids: number[], deductsVacation: boolean) =>
  (await api.post(`${BASE}/calendar-days/deduction`, { ids, deducts_vacation: deductsVacation })).data as CalendarMarkRow[];
export const retireCalendarDays = async (ids: number[]) => (await api.post(`${BASE}/calendar-days/retire`, { ids })).data as CalendarMarkRow[];
export const listPositionKeys = async (): Promise<PositionOption[]> => (await api.get(`${BASE}/position-keys`)).data;
/** Puesto principal del colaborador (catalogo); null lo quita. */
export const setPrimaryPosition = async (employeeId: number, positionId: number | null) =>
  (await api.put(`${BASE}/employees/${employeeId}/primary-position`, { position_id: positionId })).data;

export const listPrivileges = async (): Promise<Privilege[]> => (await api.get(`${BASE}/privileges`)).data;
export const grantPrivilege = async (body: { employee_id: number; reason: string; valid_until?: string }) => (await api.post(`${BASE}/privileges`, body)).data;
export const revokePrivilege = async (id: number, reason: string) => (await api.post(`${BASE}/privileges/${id}/revoke`, { reason })).data;
export const listPositionQuotas = async (): Promise<PositionQuota[]> => (await api.get(`${BASE}/position-quotas`)).data;
export const savePositionQuota = async (body: { position_key: string; max_simultaneous: number }) =>
  (await api.put(`${BASE}/position-quotas`, body)).data;

export const listDocuments = async (semesterId: number): Promise<VacationDocument[]> => (await api.get(`${BASE}/semesters/${semesterId}/documents`)).data;
export const createDocument = async (semesterId: number, docType: 'calendar' | 'addendum', directorEmployeeId: number): Promise<VacationDocument> =>
  (await api.post(`${BASE}/semesters/${semesterId}/documents`, { doc_type: docType, director_employee_id: directorEmployeeId })).data;
export const cancelDocument = async (id: number, reason: string) => (await api.post(`${BASE}/documents/${id}/cancel`, { reason })).data;

export const listAccounting = async (): Promise<{ reports: AccountingReport[]; suggested: { from: string; to: string } }> => (await api.get(`${BASE}/accounting`)).data;
export const generateAccounting = async (periodFrom: string, periodTo: string) =>
  (await api.post(`${BASE}/accounting`, { period_from: periodFrom, period_to: periodTo })).data as { id: number };
export const sendAccounting = async (id: number, email: string, message: string) =>
  (await api.post(`${BASE}/accounting/${id}/send`, { email, message })).data;

// --- Importacion del Excel de vacaciones -------------------------------------------

export const listVacationImports = async (year?: number): Promise<VacationImportItem[]> =>
  (await api.get(`${BASE}/imports`, { params: year ? { year } : {} })).data;
export const previewVacationImport = async (file: File, year: number): Promise<VacationImportPreview> => {
  const form = new FormData();
  form.append('year', String(year));
  form.append('file', file);
  return (await api.post(`${BASE}/imports/preview`, form)).data;
};
export const applyVacationImport = async (payload: VacationImportPayload): Promise<VacationImportResult> =>
  (await api.post(`${BASE}/imports`, payload)).data;

/** Días que lista la vista previa del REH-REG-014. */
export type PreviewDays = 'authorized' | 'requested' | 'both';

export const VACATION_PATHS = {
  requestPdf: (id: number) => `${BASE}/requests/${id}/pdf`,
  documentPreview: (semesterId: number, days: PreviewDays, branchId = '', directorId?: number) =>
    `${BASE}/semesters/${semesterId}/documents/preview?days=${days}${branchId ? `&branch_id=${branchId}` : ''}${directorId ? `&director_employee_id=${directorId}` : ''}`,
  documentPdf: (id: number) => `${BASE}/documents/${id}/pdf`,
  accountingExcel: (id: number) => `${BASE}/accounting/${id}/excel`,
  importTemplate: `${BASE}/imports/template`,
  certificate: (employeeId: number) => `${BASE}/employees/${employeeId}/certificate`,
  myRequestPdf: (id: number) => `/my/vacations/requests/${id}/pdf`,
  myCertificate: '/my/vacations/certificate',
};

// --- Mis vacaciones --------------------------------------------------------------

export const getMyVacations = async (): Promise<MyVacationsOverview> => (await api.get('/my/vacations')).data;
export const getMyNotices = async (): Promise<VacationNotice[]> => (await api.get('/my/vacations/notices')).data;
export const readMyNotices = async () => (await api.post('/my/vacations/notices/read')).data;
export const getMyCalendar = async (semesterId: number): Promise<MyCalendar> => (await api.get('/my/vacations/calendar', { params: { semester_id: semesterId } })).data;
export const previewMine = async (body: { kind: string; add_days: string[]; remove_days: string[] }): Promise<DraftEvaluation> =>
  (await api.post('/my/vacations/preview', body)).data;
export const submitMine = async (body: {
  kind: 'request' | 'privileged_change' | 'force_majeure'; add_days: string[]; remove_days: string[]; reason?: string; substitute_employee_id?: number; signature: string;
}) => (await api.post('/my/vacations/requests', body)).data as { id: number; folio: string; warnings: string[] };
export const cancelMine = async (id: number) => (await api.post(`/my/vacations/requests/${id}/cancel`)).data;
