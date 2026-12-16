/** Datos del registro de jornada: los mismos para PDF, CSV y JSON. */

export interface RecordEmployer {
  person_type: 'individual' | 'company';
  legal_name: string;
  tax_id: string;
  employer_registration: string | null;
}

export interface RecordCorrection {
  at: string;
  cause: string;
  by: string | null;
  note: string | null;
  /** Solo los campos que cambiaron. */
  before: Record<string, string | number | null>;
  after: Record<string, string | number | null>;
}

export interface RecordDay {
  date: string;
  result: string;
  shift_start: string | null;
  shift_end: string | null;
  /** Fecha y hora con desfase: '2027-01-04T08:01:00-06:00'. */
  clock_in: string | null;
  clock_in_source: string | null;
  clock_out: string | null;
  clock_out_source: string | null;
  breaks: Array<{ start: string; end: string }>;
  break_minutes: number | null;
  worked_hours: number | null;
  ordinary_hours: number | null;
  overtime_hours: number;
  /** Tiempo sobre el turno que no cuenta con autorizacion. */
  unauthorized_hours: number;
  incident: string | null;
  pending_review: boolean;
  corrections: RecordCorrection[];
}

export interface RecordPerson {
  employee_id: number;
  employee_number: string | null;
  name: string;
  curp: string | null;
  position: string | null;
  branch: string | null;
  days: RecordDay[];
}

export interface LaborRecord {
  employer: RecordEmployer | null;
  period: { from: string; to: string };
  scope: { branch: string | null; employee: string | null };
  people: RecordPerson[];
}

/** Datos de la emision; null en la consulta del propio colaborador, que no lleva folio. */
export interface RecordIssue {
  folio: string;
  issued_at: string;
  issued_by: string;
  seal: string;
}

export interface RecordTotals {
  worked: number;
  ordinary: number;
  overtime: number;
  unauthorized: number;
}

export const personTotals = (days: readonly RecordDay[]): RecordTotals => {
  const sum = (read: (day: RecordDay) => number | null): number => Math.round(days.reduce((total, day) => total + (read(day) ?? 0), 0) * 100) / 100;
  return {
    worked: sum((day) => day.worked_hours),
    ordinary: sum((day) => day.ordinary_hours),
    overtime: sum((day) => day.overtime_hours),
    unauthorized: sum((day) => day.unauthorized_hours),
  };
};
