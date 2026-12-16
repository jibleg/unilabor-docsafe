import pool from '../../config/db';
import { conflict, invalid } from './attendance-errors';
import { getAttendanceSettings } from './attendance-settings.service';
import { listOwnClarifications, loadDeadlines, type ClarificationView, type DayDeadline } from './clarifications.service';
import { getDayDetail, listDayResults, type DayDetail, type DayResultView } from './day-detail.service';
import { addDays, monthBounds, roundTo, type DateString } from './engine/time';
import { buildLaborRecord } from './labor-record/data.service';
import { renderLaborRecordPdf } from './labor-record/pdf';
import { todayInZone } from './timezone';

/** Mi asistencia: lo que ve cada colaborador de su propio registro de jornada. */

const FIRST_MONTH = '2026-01';

const monthRange = async (month: string) => {
  const { timezone } = await getAttendanceSettings();
  const today = todayInZone(timezone);
  if (month < FIRST_MONTH || month > today.slice(0, 7)) invalid('No hay registros de ese mes.');
  return { today, timezone, ...monthBounds(`${month}-01`) };
};

export interface MyDay extends DayResultView, DayDeadline {}

export interface MyMonth {
  today: string;
  month: string;
  first_month: string;
  profile: { full_name: string; position: string | null; branch_name: string | null; enabled: boolean };
  clarification_rule: { days: number; day_type: string };
  summary: { worked_days: number; ordinary_hours: number; overtime_hours: number; absences: number; late: number; pending_clarifications: number };
  days: MyDay[];
  clarifications: ClarificationView[];
}

const WORKED = ['present', 'late', 'early_departure', 'partial_absence'];

export const getMyMonth = async (employeeId: number, month: string): Promise<MyMonth> => {
  const { today, start, end } = await monthRange(month);
  const settings = await getAttendanceSettings();
  const [profile, results, clarifications, deadlineOf] = await Promise.all([
    pool.query<MyMonth['profile']>(
      `SELECT e.full_name, COALESCE(rp.name, e.position) AS position, b.name AS branch_name, COALESCE(p.is_enabled, FALSE) AS enabled
         FROM public.employees e
         LEFT JOIN attendance.employee_profiles p ON p.employee_id = e.id
         LEFT JOIN public.rh_positions rp ON rp.id = e.primary_position_id
         LEFT JOIN public.helpdesk_asset_units b ON b.id = e.branch_id
        WHERE e.id = $1`,
      [employeeId],
    ),
    listDayResults(employeeId, start, end),
    listOwnClarifications(employeeId),
    loadDeadlines(start, end, today),
  ]);
  const sum = (read: (day: DayResultView) => number | null): number => roundTo(results.reduce((total, day) => total + (read(day) ?? 0), 0), 2);
  return {
    today,
    month,
    first_month: FIRST_MONTH,
    profile: profile.rows[0]!,
    clarification_rule: { days: settings.clarification_days, day_type: settings.clarification_day_type },
    summary: {
      worked_days: results.filter((day) => WORKED.includes(day.day_result) || (day.worked_hours ?? 0) > 0).length,
      ordinary_hours: sum((day) => day.ordinary_hours),
      overtime_hours: sum((day) => day.overtime_hours),
      absences: results.filter((day) => day.day_result === 'absent').length,
      late: results.filter((day) => day.day_result === 'late').length,
      pending_clarifications: clarifications.filter((item) => item.status === 'pending').length,
    },
    days: results.map((day) => ({ ...day, ...deadlineOf(day.work_date) })),
    clarifications,
  };
};

export const getMyDay = async (employeeId: number, date: DateString): Promise<DayDetail & DayDeadline> => {
  const { timezone } = await getAttendanceSettings();
  const today = todayInZone(timezone);
  if (date > today) invalid('Ese día aún no llega.');
  const [detail, deadlineOf] = await Promise.all([getDayDetail(employeeId, date), loadDeadlines(date, date, today)]);
  return { ...detail, ...deadlineOf(date) };
};

/** Registro del mes en PDF, sin folio: es una consulta personal, no el documento para la autoridad. */
export const renderMyMonthPdf = async (employeeId: number, month: string): Promise<Buffer> => {
  const { today, timezone, start, end } = await monthRange(month);
  const yesterday = addDays(today, -1);
  const to = end < yesterday ? end : yesterday;
  if (to < start) return conflict('Aún no hay días cerrados en ese mes.');
  const record = await buildLaborRecord({ employerId: null, employeeId, from: start, to });
  return renderLaborRecordPdf(record, null, new Date(), timezone);
};
