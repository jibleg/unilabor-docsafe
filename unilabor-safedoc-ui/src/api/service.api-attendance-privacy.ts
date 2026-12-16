import api from './axios';

// Aviso de privacidad de Control de Asistencias: administración (Parámetros) y firma (Mis vacaciones).

export interface PrivacyNotice {
  id: number;
  version: number;
  title: string;
  body: string;
  /** Día (AAAA-MM-DD) desde el que la falta de firma bloquea las solicitudes; null = no bloquea. */
  enforced_from: string | null;
  /** true si el bloqueo ya aplica hoy. */
  enforced: boolean;
}

export interface PrivacyNoticeVersion {
  id: number;
  version: number;
  title: string;
  published_at: string;
  published_by_name: string | null;
  withdrawn_at: string | null;
  signed_count: number;
}

export interface PrivacyNoticeEmployee {
  employee_id: number;
  full_name: string;
  branch_name: string | null;
  has_user: boolean;
  signed_at: string | null;
}

export interface PrivacyNoticeAdminView {
  current: PrivacyNotice | null;
  versions: PrivacyNoticeVersion[];
  employees: PrivacyNoticeEmployee[];
}

const BASE = '/attendance/privacy-notice';

export const getPrivacyNotice = async (): Promise<PrivacyNoticeAdminView> => (await api.get(BASE)).data;
export const publishPrivacyNotice = async (body: { title: string; body: string; enforced_from: string | null }): Promise<PrivacyNoticeAdminView> => (await api.post(BASE, body)).data;
export const setPrivacyNoticeEnforcement = async (enforcedFrom: string | null): Promise<PrivacyNoticeAdminView> =>
  (await api.put(`${BASE}/enforcement`, { enforced_from: enforcedFrom })).data;
export const withdrawPrivacyNotice = async (): Promise<PrivacyNoticeAdminView> => (await api.post(`${BASE}/withdraw`)).data;

export const signMyPrivacyNotice = async (noticeId: number, signature: string): Promise<void> => {
  await api.post('/my/vacations/privacy-notice/sign', { notice_id: noticeId, signature });
};
