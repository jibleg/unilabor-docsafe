/** Importacion del Excel de vacaciones (asistente de RH en /attendance/vacations). */

export type ImportColumn = 'name' | 'email' | 'hire_date' | 'total' | 'holy_week' | 'h1' | 'h2';
export type NumericColumn = 'total' | 'holy_week' | 'h1' | 'h2';
export type IssueLevel = 'error' | 'review' | 'warning' | 'info';

export interface ImportIssue {
  level: IssueLevel;
  field: ImportColumn | 'row';
  code: string;
  message: string;
}

export interface ImportRow {
  row_number: number;
  name: string;
  email: string;
  hire_date: string | null;
  raw: Record<NumericColumn, string>;
  values: Record<NumericColumn, number | null>;
  holy_week_days: number | null;
  difference: number | null;
  employee: { id: number; full_name: string; hire_date: string | null } | null;
  issues: ImportIssue[];
  status: 'ok' | 'review' | 'error';
}

export interface VacationImportItem {
  id: number;
  year: number;
  file_name: string;
  imported_rows: number;
  total_h1: number;
  total_h2: number;
  special: number;
  excluded: number;
  created_by_name: string | null;
  created_at: string;
}

export interface VacationImportPreview {
  year: number;
  file_name: string;
  sheet_name: string;
  sheet_header_row: number | null;
  missing_columns: ImportColumn[];
  rows: ImportRow[];
  not_in_file: Array<{ id: number; full_name: string; email: string | null }>;
  context: {
    semesters: Array<{ half: 1 | 2; exists: boolean; window_status: string | null; calculated: boolean }>;
    already_fixed: number;
    last_import: VacationImportItem | null;
  };
}

export interface VacationImportPayload {
  year: number;
  file_name: string;
  rows: Array<{ employee_id: number; row_number: number; free_h1: number; free_h2: number; special_reason: string | null }>;
  excluded: Array<{ row_number: number; name: string; email: string; reason: string }>;
}

export interface VacationImportResult {
  import_id: number;
  year: number;
  imported: number;
  total_h1: number;
  total_h2: number;
  special: number;
  excluded: number;
  calculated: boolean;
  can_request: { h1: number; h2: number };
}
