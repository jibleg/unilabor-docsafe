import pool from '../../../config/db';
import { withTransaction } from '../../../utils/transaction';
import { sendDesignedEmail } from '../../email.service';
import { conflict, invalid, notFound } from '../attendance-errors';
import { addDays, roundTo } from '../engine/time';
import { accountingEmailSubject, buildAccountingEmail } from './accounting-email';
import { buildAccountingSheet } from './accounting-workbook';
import { loadYearSummaries } from './year-summary.service';

/**
 * Relacion quincenal para Contabilidad (REH-INS-002: la prima vacacional del 25 %
 * se paga una quincena antes). Lista a cada colaborador una sola vez por semestre:
 * en el rango donde inicia su primera vacacion autorizada del semestre. RH la
 * manda por correo y queda a quien y cuando se envio (evidencia).
 */

export interface AccountingRow {
  employee_code: string;
  full_name: string;
  branch_name: string | null;
  position: string | null;
  start_date: string;
  end_date: string;
  /** Dias que le tocan en el semestre, sin colectivos: autorizados + solicitados + no solicitados. */
  semester_days: number | null;
  authorized_days: number | null;
  /** Solicitados que RH aun no resuelve. */
  requested_days: number | null;
  unrequested_days: number | null;
  folio: string | null;
}

export interface AccountingReportView {
  id: number;
  period_from: string;
  period_to: string;
  rows: number;
  generated_by_name: string | null;
  generated_at: string;
  sent_at: string | null;
  sent_to: string | null;
  sent_by_name: string | null;
}

/** Quincena siguiente a la fecha: 1-15 o 16-fin de mes. */
export const nextFortnight = (today: string): { from: string; to: string } => {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  if (d <= 15) {
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from: `${today.slice(0, 7)}-16`, to: `${today.slice(0, 7)}-${String(lastDay).padStart(2, '0')}` };
  }
  const next = addDays(`${today.slice(0, 7)}-28`, 5).slice(0, 7);
  return { from: `${next}-01`, to: `${next}-15` };
};

/** Primer dia del semestre (1-ene o 1-jul) de una fecha. */
export const semesterStart = (date: string): string => `${date.slice(0, 4)}-${date.slice(5, 7) <= '06' ? '01' : '07'}-01`;

/** Inicio, fin y folio son de la primera vacacion; los dias son el saldo del semestre, igual que en la ficha. */
export const loadAccountingRows = async (from: string, to: string): Promise<AccountingRow[]> => {
  const { rows } = await pool.query<Omit<AccountingRow, 'semester_days' | 'authorized_days' | 'requested_days' | 'unrequested_days'> & { employee_id: string }>(
    `SELECT first.employee_id, first.employee_code, first.full_name, first.branch_name, first.position, first.start_date::text, first.end_date::text, first.folio
       FROM (
     SELECT DISTINCT ON (e.id) e.id::text AS employee_id, e.employee_code, e.full_name, u.name AS branch_name, COALESCE(pp.name, e.position) AS position, i.start_date, i.end_date, r.folio
       FROM attendance.incidents i
       JOIN attendance.incident_types t ON t.id = i.incident_type_id
       JOIN public.employees e ON e.id = i.employee_id
       LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id
       LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id
       LEFT JOIN attendance.vacation_requests r ON r.id = i.vacation_request_id
      WHERE i.incident_status = 'authorized' AND t.deducts_vacation AND NOT t.is_hourly
        AND i.start_date BETWEEN $3::date AND $2::date
      ORDER BY e.id, i.start_date, i.id
       ) first
      WHERE first.start_date >= $1::date`,
    [from, to, semesterStart(from)],
  );
  if (rows.length === 0) return [];
  const summaries = await loadYearSummaries(Number(from.slice(0, 4)));
  const half = from.slice(5, 7) <= '06' ? 1 : 2;
  // Alfabetico en español: los acentos no alteran el orden.
  rows.sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'));
  return rows.map(({ employee_id: employeeId, folio, ...row }) => {
    // Sin resumen (colaborador dado de baja) los dias quedan vacios.
    const semester = summaries.get(Number(employeeId))?.semesters.find((item) => item.half === half);
    return {
      ...row,
      semester_days: semester ? roundTo(semester.used_days + semester.pending_days + semester.available_days, 1) : null,
      authorized_days: semester?.used_days ?? null,
      requested_days: semester?.pending_days ?? null,
      unrequested_days: semester?.available_days ?? null,
      folio,
    };
  });
};

export const listAccountingReports = async (): Promise<AccountingReportView[]> => {
  const { rows } = await pool.query<{
    id: string; period_from: string; period_to: string; rows: number; generated_by_name: string | null; generated_at: Date;
    sent_at: Date | null; sent_to: string | null; sent_by_name: string | null;
  }>(
    `SELECT a.id::text, a.period_from::text, a.period_to::text, jsonb_array_length(a.snapshot)::int AS rows,
            gu.full_name AS generated_by_name, a.generated_at, a.sent_at, a.sent_to, su.full_name AS sent_by_name
       FROM attendance.vacation_accounting_reports a
       LEFT JOIN public.users gu ON gu.id = a.generated_by_user_id
       LEFT JOIN public.users su ON su.id = a.sent_by_user_id
      ORDER BY a.period_from DESC, a.id DESC LIMIT 48`,
  );
  return rows.map((row) => ({
    id: Number(row.id),
    period_from: row.period_from,
    period_to: row.period_to,
    rows: row.rows,
    generated_by_name: row.generated_by_name,
    generated_at: row.generated_at.toISOString(),
    sent_at: row.sent_at ? row.sent_at.toISOString() : null,
    sent_to: row.sent_to,
    sent_by_name: row.sent_by_name,
  }));
};

export const generateAccountingReport = async (from: string, to: string, userId: string): Promise<number> => {
  if (to < from) invalid('La fecha final no puede ser anterior a la inicial.');
  if (semesterStart(from) !== semesterStart(to)) invalid('El periodo debe quedar dentro de un mismo semestre.');
  const rows = await loadAccountingRows(from, to);
  const { rows: inserted } = await pool.query<{ id: string }>(
    `INSERT INTO attendance.vacation_accounting_reports (period_from, period_to, snapshot, generated_by_user_id)
     VALUES ($1::date, $2::date, $3, $4) RETURNING id::text`,
    [from, to, JSON.stringify(rows), userId],
  );
  return Number(inserted[0]?.id);
};

/**
 * Manda la relacion por correo con el Excel adjunto y registra a quien y cuando
 * (evidencia). Si el correo no sale, la relacion sigue «Sin enviar». El bloqueo
 * del renglon evita que un doble clic la mande dos veces.
 */
export const sendAccountingReport = async (id: number, email: string, message: string, userId: string): Promise<void> => {
  const { buffer, fileName } = await buildAccountingWorkbook(id);
  await withTransaction(async (client) => {
    const { rows } = await client.query<{ period_from: string; period_to: string; snapshot: AccountingRow[]; sent_at: Date | null; sender: string | null }>(
      `SELECT a.period_from::text, a.period_to::text, a.snapshot, a.sent_at, (SELECT full_name FROM public.users WHERE id = $2) AS sender
         FROM attendance.vacation_accounting_reports a WHERE a.id = $1 FOR UPDATE OF a`,
      [id, userId],
    );
    const report = rows[0];
    if (!report) return notFound('Relacion no encontrada.');
    if (report.sent_at) conflict('Esta relación ya se envió.');
    // Las generadas antes del desglose de dias repiten colaboradores y no traen esos datos.
    if (report.snapshot.some((row) => row.semester_days === undefined)) {
      conflict('Esta relación es de una versión anterior y no trae el desglose de días. Genera una nueva del mismo periodo y envía esa.');
    }
    const input = { ...report, rows: report.snapshot, message, sender: report.sender ?? 'Coordinación' };
    const subject = accountingEmailSubject(input);
    const sent = await sendDesignedEmail(
      email,
      subject,
      (logoSrc) => buildAccountingEmail(input, logoSrc),
      [{ filename: fileName, content: buffer, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }],
      { template: 'vacation_accounting', bodyText: `${subject}. ${report.snapshot.length} colaboradores. Adjunto: ${fileName}` },
    ).catch((error: unknown) => {
      console.error('[vacaciones] correo a Contabilidad:', error);
      return conflict('El correo no se pudo enviar. Revisa la dirección e intenta de nuevo.');
    });
    if (!sent) conflict('El envío de correos está desactivado en este servidor.');
    await client.query(
      'UPDATE attendance.vacation_accounting_reports SET sent_at = NOW(), sent_to = $2, sent_by_user_id = $3 WHERE id = $1',
      [id, email, userId],
    );
  });
};

export const buildAccountingWorkbook = async (id: number): Promise<{ buffer: Buffer; fileName: string }> => {
  const { rows } = await pool.query<{ period_from: string; period_to: string; snapshot: AccountingRow[] }>(
    'SELECT period_from::text, period_to::text, snapshot FROM attendance.vacation_accounting_reports WHERE id = $1',
    [id],
  );
  const report = rows[0];
  if (!report) return notFound('Relacion no encontrada.');
  const buffer = await buildAccountingSheet(report);
  return { buffer, fileName: `Vacaciones-Contabilidad-${report.period_from}-${report.period_to}.xlsx` };
};
