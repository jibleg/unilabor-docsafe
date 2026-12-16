import api from './axios';

// Conservación: eliminación de biométricos tras la baja.

export type RetentionState = 'waiting' | 'on_device' | 'due' | 'deleted';

export interface RetentionRow {
  employee_id: number;
  full_name: string;
  branch_name: string | null;
  terminated_on: string;
  due_on: string;
  state: RetentionState;
  deleted_at: string | null;
  deleted_by_name: string | null;
}

export const getRetention = async (): Promise<{ deletion_days: number; rows: RetentionRow[] }> => (await api.get('/attendance/retention')).data;

export const deleteBiometrics = async (employeeId: number, reason: string): Promise<void> => {
  await api.post(`/attendance/retention/${employeeId}/delete-biometrics`, { reason });
};
