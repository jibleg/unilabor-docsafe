import ExcelJS from 'exceljs';
import pool from '../../../config/db';
import { conflict, invalid, notFound } from '../attendance-errors';
import { addDays } from '../engine/time';

/**
 * Relacion quincenal para Contabilidad (REH-INS-002: la prima vacacional del 25 %
 * se paga una quincena antes). Lista las vacaciones autorizadas que inician en el
 * rango; RH la descarga y registra a quien y cuando la envio (evidencia).
 */

export interface AccountingRow {
  employee_code: string;
  full_name: string;
  branch_name: string | null;
  position: string | null;
  start_date: string;
  end_date: string;
  days: number;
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

const loadRows = async (from: string, to: string): Promise<AccountingRow[]> => {
  const { rows } = await pool.query<AccountingRow & { days: number | null }>(
    `SELECT e.employee_code, e.full_name, u.name AS branch_name, COALESCE(pp.name, e.position) AS position, i.start_date::text, i.end_date::text,
            COALESCE(i.days, 0)::float8 AS days, r.folio
       FROM attendance.incidents i
       JOIN attendance.incident_types t ON t.id = i.incident_type_id
       JOIN public.employees e ON e.id = i.employee_id
       LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id
       LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id
       LEFT JOIN attendance.vacation_requests r ON r.id = i.vacation_request_id
      WHERE i.incident_status = 'authorized' AND t.deducts_vacation AND NOT t.is_hourly
        AND i.start_date BETWEEN $1::date AND $2::date
      ORDER BY i.start_date, e.full_name`,
    [from, to],
  );
  return rows.map((row) => ({ ...row, days: row.days ?? 0 }));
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
  const rows = await loadRows(from, to);
  const { rows: inserted } = await pool.query<{ id: string }>(
    `INSERT INTO attendance.vacation_accounting_reports (period_from, period_to, snapshot, generated_by_user_id)
     VALUES ($1::date, $2::date, $3, $4) RETURNING id::text`,
    [from, to, JSON.stringify(rows), userId],
  );
  return Number(inserted[0]?.id);
};

export const markAccountingReportSent = async (id: number, sentTo: string, userId: string): Promise<void> => {
  const recipient = sentTo.trim();
  if (recipient.length < 3) invalid('Indica a quien se envio (persona o correo de Contabilidad).');
  const { rowCount } = await pool.query(
    `UPDATE attendance.vacation_accounting_reports SET sent_at = NOW(), sent_to = $2, sent_by_user_id = $3
      WHERE id = $1 AND sent_at IS NULL`,
    [id, recipient, userId],
  );
  if (!rowCount) conflict('La relacion no existe o ya se registro como enviada.');
};

export const buildAccountingWorkbook = async (id: number): Promise<{ buffer: Buffer; fileName: string }> => {
  const { rows } = await pool.query<{ period_from: string; period_to: string; snapshot: AccountingRow[] }>(
    'SELECT period_from::text, period_to::text, snapshot FROM attendance.vacation_accounting_reports WHERE id = $1',
    [id],
  );
  const report = rows[0];
  if (!report) return notFound('Relacion no encontrada.');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'UNILABOR · SafeDoc';
  const sheet = workbook.addWorksheet('Vacaciones');
  sheet.addRow([`Relación de vacaciones para prima vacacional · del ${report.period_from} al ${report.period_to}`]).font = { bold: true, size: 12 };
  sheet.addRow([]);
  const header = sheet.addRow(['No. empleado', 'Colaborador', 'Sucursal', 'Puesto', 'Inicio', 'Fin', 'Días', 'Folio']);
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E2F3' } };
  });
  for (const row of report.snapshot) {
    sheet.addRow([row.employee_code, row.full_name, row.branch_name ?? '', row.position ?? '', row.start_date, row.end_date, row.days, row.folio ?? '']);
  }
  [14, 38, 22, 30, 12, 12, 8, 20].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  return { buffer, fileName: `Vacaciones-Contabilidad-${report.period_from}-${report.period_to}.xlsx` };
};
