import api from './axios';
import type { DayVersion, PunchType, ReviewStatus, VerificationMethod } from './service.api-attendance-days';
import type { DayResultCode } from '../components/attendance/shared/dayResult';

// Mi asistencia (colaborador) y respuesta de aclaraciones (RH).

export type ClarificationKind = 'missing_in' | 'missing_out' | 'wrong_time' | 'absence' | 'other';
export type ClarificationStatus = 'pending' | 'accepted' | 'rejected';

export interface Clarification {
  id: number;
  employee: { id: number; full_name: string; branch_name: string | null };
  work_date: string;
  kind: ClarificationKind;
  requested_in: string | null;
  requested_out: string | null;
  comment: string;
  deadline: string;
  file_name: string | null;
  status: ClarificationStatus;
  response: string | null;
  resolved_by_name: string | null;
  resolved_at: string | null;
  incident_name: string | null;
  punches_created: number;
  created_at: string;
}

export interface DayResult {
  work_date: string;
  expected_start_time: string | null;
  expected_end_time: string | null;
  clock_in_at: string | null;
  clock_out_at: string | null;
  day_result: DayResultCode;
  reason: string | null;
  incident_name: string | null;
  late_minutes: number;
  worked_hours: number | null;
  ordinary_hours: number | null;
  overtime_hours: number;
  unauthorized_hours: number;
  break_minutes: number | null;
  has_pending_review: boolean;
}

export interface DayPunch {
  id: number;
  punch_type: PunchType | null;
  punched_at: string;
  source: string;
  verification_method: VerificationMethod;
  review_status: ReviewStatus;
  manual_justification: string | null;
}

export interface DayDetail {
  result: DayResult | null;
  punches: DayPunch[];
  versions: DayVersion[];
}

interface Deadline {
  deadline: string;
  /** null = ya venció; 0 = vence hoy. */
  days_left: number | null;
}

export type MyDay = DayResult & Deadline;

export interface MyMonth {
  today: string;
  month: string;
  first_month: string;
  profile: { full_name: string; position: string | null; branch_name: string | null; enabled: boolean };
  clarification_rule: { days: number; day_type: 'business' | 'calendar' };
  summary: { worked_days: number; ordinary_hours: number; overtime_hours: number; absences: number; late: number; pending_clarifications: number };
  days: MyDay[];
  clarifications: Clarification[];
}

export const MY_ATTENDANCE_PDF = '/my/attendance/pdf';
export const myClarificationFile = (id: number): string => `/my/attendance/clarifications/${id}/file`;

export const getMyMonth = async (month: string): Promise<MyMonth> => (await api.get('/my/attendance', { params: { month } })).data;
export const getMyDay = async (date: string): Promise<DayDetail & Deadline> => (await api.get(`/my/attendance/days/${date}`)).data;

export interface ClarificationInput {
  work_date: string;
  kind: ClarificationKind;
  requested_in: string;
  requested_out: string;
  comment: string;
  file: File | null;
}

export const requestClarification = async ({ file, ...fields }: ClarificationInput): Promise<Clarification> => {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  if (file) form.append('file', file);
  return (await api.post('/my/attendance/clarifications', form)).data.clarification;
};

// ---------- RH ----------

export interface SuggestedPunch {
  punch_type: 'in' | 'out';
  date: string;
  time: string;
}

export interface ClarificationDetail {
  clarification: Clarification;
  day: DayDetail;
  suggested_punches: SuggestedPunch[];
}

export interface ClarificationList {
  data: Clarification[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  pending: number;
}

export const clarificationFile = (id: number): string => `/attendance/clarifications/${id}/file`;

export const listClarifications = async (params: { status?: string; page: number; limit: number }): Promise<ClarificationList> =>
  (await api.get('/attendance/clarifications', { params: params.status ? params : { page: params.page, limit: params.limit } })).data;

export const countPendingClarifications = async (): Promise<number> => (await api.get('/attendance/clarifications/pending-count')).data.pending;

export const getClarification = async (id: number): Promise<ClarificationDetail> => (await api.get(`/attendance/clarifications/${id}`)).data;

export const acceptClarification = async (
  id: number,
  body: { response?: string; punches?: SuggestedPunch[]; incident?: { incident_type_id: number; hours?: number } },
): Promise<{ warnings: string[] }> => (await api.post(`/attendance/clarifications/${id}/accept`, body)).data;

export const rejectClarification = async (id: number, response: string): Promise<void> => {
  await api.post(`/attendance/clarifications/${id}/reject`, { response });
};
