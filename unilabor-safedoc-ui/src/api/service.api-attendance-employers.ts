import api from './axios';

// Patrones, CURP y checadas anteriores (datos obligatorios del registro de jornada).

export type PersonType = 'individual' | 'company';

export const PERSON_TYPE_LABEL: Record<PersonType, string> = { individual: 'Persona física', company: 'Persona moral' };

export interface Employer {
  id: number;
  person_type: PersonType;
  legal_name: string;
  tax_id: string;
  employer_registration: string | null;
  is_active: boolean;
  employee_count: number;
}

export type EmployerInput = Omit<Employer, 'id' | 'employee_count'>;

export const listEmployers = async (): Promise<Employer[]> => (await api.get('/attendance/employers')).data.employers;

export const saveEmployer = async (id: number | null, body: EmployerInput): Promise<Employer> =>
  (id === null ? await api.post('/attendance/employers', body) : await api.put(`/attendance/employers/${id}`, body)).data.employer;

export const assignEmployer = async (body: { employer_id: number; start_date: string; employee_ids: number[] }): Promise<{ assigned: number; unchanged: number }> =>
  (await api.post('/attendance/employers/assign', body)).data;

/** CURP completa: requiere ATTENDANCE.IDENTITY.MANAGE y la consulta queda en la bitácora. */
export const getEmployeeCurp = async (employeeId: number): Promise<string | null> => (await api.get(`/attendance/employees/${employeeId}/curp`)).data.curp;

export const linkEmployeePunches = async (employeeId: number): Promise<{ linked: number; recalculated: boolean }> =>
  (await api.post(`/attendance/employees/${employeeId}/link-punches`)).data;

export interface CurpCandidate {
  employee_id: number;
  full_name: string;
  branch_name: string | null;
  /** Constancia vigente en el expediente de RH, o null. */
  document_id: number | null;
}

/** Activos sin CURP capturada: requiere administrar la CURP y consultar expedientes de RH. */
export const listCurpCandidates = async (): Promise<CurpCandidate[]> => (await api.get('/attendance/employees/curp-candidates')).data.candidates;

/** Guarda solo a quien aún no tiene CURP; las filas rechazadas vuelven con su motivo. */
export const saveCurpBatch = async (
  items: Array<{ employee_id: number; curp: string }>,
): Promise<{ saved: number[]; failed: Array<{ employee_id: number; message: string }> }> => (await api.post('/attendance/employees/curp-batch', { items })).data;
