import api from './axios';
import { downloadAttendanceFile, openAttendanceFile } from './service.api-attendance-common';

// Contingencia: hoja impresa y captura de la jornada cuando el reloj no funciona.

export interface ContingencyPerson {
  id: number;
  full_name: string;
  number: string | null;
}

export interface ContingencyRow {
  employee_id: number;
  in: string | null;
  break_start: string | null;
  break_end: string | null;
  out: string | null;
}

export interface ContingencyInput {
  branch_id: string;
  work_date: string;
  reason: string;
  rows: ContingencyRow[];
  file: File;
}

export interface ContingencyResult {
  id: number;
  people: number;
  punches: number;
  recalculated: boolean;
}

export const getContingencyRoster = async (branchId: string): Promise<ContingencyPerson[]> =>
  (await api.get('/attendance/contingencies/roster', { params: { branch_id: branchId } })).data.people;

export const captureContingency = async ({ file, rows, ...fields }: ContingencyInput): Promise<ContingencyResult> => {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  form.append('rows', JSON.stringify(rows));
  form.append('file', file);
  return (await api.post('/attendance/contingencies', form)).data;
};

export const downloadContingencySheet = (branchId: string, date: string): Promise<void> =>
  downloadAttendanceFile('/attendance/contingencies/sheet.pdf', { branch_id: branchId, date }, 'Hoja-contingencia.pdf');

export const openContingencyFile = (id: number): Promise<void> => openAttendanceFile(`/attendance/contingencies/${id}/file`);
