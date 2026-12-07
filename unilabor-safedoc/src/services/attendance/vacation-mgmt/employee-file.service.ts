import pool from '../../../config/db';
import { getEmployeeVacations, type EmployeeVacations } from '../vacation-balance.service';
import { attendanceToday } from '../vacation-periods.service';
import { hasActivePrivilege, loadEmployeeProfile, type EmployeeVacationProfile } from './context.service';
import { listRequests, type RequestListItem } from './requests-query.service';
import { loadAllotmentStatus, semesterLabel, type AllotmentStatus } from './semesters.service';
import { loadEmployeeCollectiveDays, type EmployeeCollectiveYear } from './collective-days.service';
import { listEmployeeTransfers, type AllotmentTransfer } from './transfers.service';
import { loadYearSummaries, vacationYears, type YearSummary } from './year-summary.service';

/** Ficha de vacaciones de un colaborador: derecho, cupos por semestre, solicitudes, dias y avisos. */

export interface SemesterAllotment extends AllotmentStatus {
  semester_id: number;
  label: string;
  start_date: string;
  end_date: string;
}

export interface VacationIncident {
  id: number;
  start_date: string;
  end_date: string;
  days: number | null;
  type: 'vacation' | 'company_rest';
  folio: string | null;
  kind: string | null;
  status: string;
  notes: string | null;
}

export interface NoticeTrace {
  id: number;
  kind: string;
  title: string;
  created_at: string;
  delivered_at: string | null;
  read_at: string | null;
  email_sent_at: string | null;
}

export interface EmployeeVacationFile {
  profile: EmployeeVacationProfile;
  /** Periodos por aniversario (constancia del art. 81). El saldo que se usa es el del año: `years`. */
  legal: EmployeeVacations;
  /** Saldo por año, del arranque al vigente (cada año inicia en 0). */
  years: YearSummary[];
  current_year: number;
  privileged: boolean;
  privilege: { id: number; reason: string; valid_until: string | null; granted_at: string } | null;
  allotments: SemesterAllotment[];
  /** Dias que RH movio entre semestres (vigentes y cancelados). */
  transfers: AllotmentTransfer[];
  /** Dias colectivos (Semana Santa...) de los años con semestres vigentes y si descuentan de sus vacaciones. */
  collective: EmployeeCollectiveYear[];
  requests: RequestListItem[];
  incidents: VacationIncident[];
  notices: NoticeTrace[];
}

export const getEmployeeVacationFile = async (employeeId: number): Promise<EmployeeVacationFile> => {
  // En paralelo: la BD esta en otro servidor y cada consulta en serie suma su viaje de red.
  const [profile, today, semesters] = await Promise.all([
    loadEmployeeProfile(employeeId),
    attendanceToday(),
    pool.query<{ id: string; year: number; half: number; start_date: string; end_date: string }>(
      `SELECT s.id::text, s.year, s.half, s.start_date::text, s.end_date::text
         FROM attendance.vacation_semesters s
        WHERE EXISTS (SELECT 1 FROM attendance.vacation_allotments a WHERE a.semester_id = s.id AND a.employee_id = $1)
        ORDER BY s.year DESC, s.half DESC`,
      [employeeId],
    ),
  ]);
  // Cupos de cada semestre y, con ellos, los colectivos de los años vigentes.
  const loadAllotments = async (): Promise<{ allotments: SemesterAllotment[]; collective: EmployeeCollectiveYear[] }> => {
    const statuses = await Promise.all(semesters.rows.map((semester) => loadAllotmentStatus(Number(semester.id), employeeId)));
    const allotments: SemesterAllotment[] = [];
    semesters.rows.forEach((semester, index) => {
      const status = statuses[index]!.get(employeeId);
      if (status) {
        allotments.push({
          ...status,
          semester_id: Number(semester.id),
          label: semesterLabel(semester.year, semester.half),
          start_date: semester.start_date,
          end_date: semester.end_date,
        });
      }
    });
    const liveYears = [...new Set(allotments.filter((item) => item.end_date >= today).map((item) => Number(item.start_date.slice(0, 4))))].sort();
    const collective = await Promise.all(liveYears.map((year) => loadEmployeeCollectiveDays(employeeId, year)));
    return { allotments, collective };
  };
  const loadYears = async (): Promise<{ current: number; years: YearSummary[] }> => {
    const { current, years: yearList } = await vacationYears();
    const summaries = await Promise.all(yearList.map((year) => loadYearSummaries(year, employeeId)));
    return { current, years: summaries.map((map) => map.get(employeeId)).filter((summary): summary is YearSummary => Boolean(summary)) };
  };
  const [{ allotments, collective }, { current, years }, [legal, privileged, privilege, requests, incidents, notices, transfers]] = await Promise.all([
    loadAllotments(),
    loadYears(),
    Promise.all([
      getEmployeeVacations(employeeId),
      hasActivePrivilege(employeeId, today),
      pool.query<{ id: string; reason: string; valid_until: string | null; granted_at: Date }>(
        `SELECT id::text, reason, valid_until::text, granted_at FROM attendance.vacation_privileges
          WHERE employee_id = $1 AND revoked_at IS NULL LIMIT 1`,
        [employeeId],
      ),
      listRequests({ employee_id: employeeId, page: 1, limit: 100 }),
      pool.query<{
        id: string; start_date: string; end_date: string; days: number | null; code: string; folio: string | null; kind: string | null;
        incident_status: string; authorization_notes: string | null;
      }>(
        `SELECT i.id::text, i.start_date::text, i.end_date::text, i.days::float8, t.code, r.folio, r.kind, i.incident_status, i.authorization_notes
           FROM attendance.incidents i
           JOIN attendance.incident_types t ON t.id = i.incident_type_id
           LEFT JOIN attendance.vacation_requests r ON r.id = i.vacation_request_id
          WHERE i.employee_id = $1 AND (t.deducts_vacation OR t.code = 'company_rest') AND NOT t.is_hourly
            AND i.incident_status IN ('authorized', 'cancelled')
          ORDER BY i.start_date DESC, i.id DESC LIMIT 200`,
        [employeeId],
      ),
      pool.query<{ id: string; kind: string; title: string; created_at: Date; delivered_at: Date | null; read_at: Date | null; email_sent_at: Date | null }>(
        `SELECT id::text, kind, title, created_at, delivered_at, read_at, email_sent_at
           FROM attendance.vacation_notices WHERE employee_id = $1 ORDER BY created_at DESC LIMIT 50`,
        [employeeId],
      ),
      listEmployeeTransfers(employeeId),
    ]),
  ]);
  const iso = (value: Date | null) => (value ? value.toISOString() : null);
  return {
    profile,
    legal,
    years,
    current_year: current,
    privileged,
    privilege: privilege.rows[0]
      ? {
          id: Number(privilege.rows[0].id),
          reason: privilege.rows[0].reason,
          valid_until: privilege.rows[0].valid_until,
          granted_at: privilege.rows[0].granted_at.toISOString(),
        }
      : null,
    allotments,
    transfers,
    collective,
    requests: requests.data,
    incidents: incidents.rows.map((row) => ({
      id: Number(row.id),
      start_date: row.start_date,
      end_date: row.end_date,
      days: row.days,
      type: row.code === 'company_rest' ? 'company_rest' : 'vacation',
      folio: row.folio,
      kind: row.kind,
      status: row.incident_status,
      notes: row.authorization_notes,
    })),
    notices: notices.rows.map((row) => ({
      id: Number(row.id),
      kind: row.kind,
      title: row.title,
      created_at: row.created_at.toISOString(),
      delivered_at: iso(row.delivered_at),
      read_at: iso(row.read_at),
      email_sent_at: iso(row.email_sent_at),
    })),
  };
};
