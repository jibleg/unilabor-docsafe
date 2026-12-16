import api from './axios';
import { downloadAttendanceFile } from './service.api-attendance-common';

// Registro de jornada para la autoridad laboral: vista previa, emisión, descarga y verificación.

export type RecordFormat = 'pdf' | 'csv' | 'json';
export const RECORD_FORMATS: RecordFormat[] = ['pdf', 'csv', 'json'];

export interface RecordScope {
  employer_id: number;
  from: string;
  to: string;
  branch_id?: number;
  employee_id?: number;
}

export type RecordNoticeCode = 'missing_curp' | 'missing_position' | 'pending_review' | 'no_records' | 'without_employer' | 'unlinked_punches';

export interface RecordPreview {
  people: number;
  days: number;
  worked_hours: number;
  overtime_hours: number;
  notices: Array<{ code: RecordNoticeCode; count: number; names: string[] }>;
}

export interface RecordExport {
  id: number;
  folio: string;
  employer_name: string;
  period_from: string;
  period_to: string;
  branch_name: string | null;
  employee_name: string | null;
  people_count: number;
  day_count: number;
  created_at: string;
  created_by_name: string | null;
}

export interface RecordVerification {
  status: 'valid' | 'altered' | 'unknown';
  format: RecordFormat | null;
  record: RecordExport | null;
}

export const previewLaborRecord = async (scope: RecordScope): Promise<RecordPreview> =>
  (await api.get('/attendance/labor-record/preview', { params: scope })).data;

export const emitLaborRecord = async (scope: RecordScope): Promise<RecordExport> =>
  (await api.post('/attendance/labor-record/exports', scope)).data.record;

export const listLaborRecords = async (params: { page: number; limit: number }) =>
  (await api.get('/attendance/labor-record/exports', { params })).data as {
    data: RecordExport[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  };

export const downloadLaborRecord = (record: Pick<RecordExport, 'id' | 'folio'>, format: RecordFormat): Promise<void> =>
  downloadAttendanceFile(`/attendance/labor-record/exports/${record.id}/${format}`, {}, `${record.folio}.${format}`);

export const verifyLaborRecord = async (file: File): Promise<RecordVerification> => {
  const form = new FormData();
  form.append('file', file);
  return (await api.post('/attendance/labor-record/verify', form)).data;
};
