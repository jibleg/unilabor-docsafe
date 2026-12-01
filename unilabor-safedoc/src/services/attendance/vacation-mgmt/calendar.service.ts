import pool from '../../../config/db';
import type { Queryable } from '../../../utils/transaction';
import { getAttendanceSettings } from '../attendance-settings.service';
import { invalid, notFound } from '../attendance-errors';
import { addDays } from '../engine/time';
import {
  holidayAdjacentDays,
  normalizePositionKey,
  type CalendarMark,
  type CalendarMarkKind,
} from '../engine/vacation-rules';

/**
 * Catalogo de dias del REH-REG-014: colectivos (azul), bloqueados (gris), por
 * puesto (rojo) y evaluaciones externas. Los festivos viven en
 * attendance.holidays; el bloqueo junto a festivo se calcula.
 */

export interface CalendarDayRow extends CalendarMark {
  id: number;
  is_active: boolean;
  updated_at: string;
}

const MARK_KINDS: readonly CalendarMarkKind[] = ['collective', 'blocked', 'position_blocked', 'evaluation', 'dg_blocked'];

interface MarkDbRow {
  id: string;
  day_date: string;
  kind: CalendarMarkKind;
  label: string;
  position_keys: string[] | null;
  branch_ids: string[] | null;
  is_active: boolean;
  updated_at: Date;
}

const toMark = (row: MarkDbRow): CalendarDayRow => ({
  id: Number(row.id),
  date: row.day_date,
  kind: row.kind,
  label: row.label,
  positionKeys: row.position_keys && row.position_keys.length ? row.position_keys : null,
  branchIds: row.branch_ids && row.branch_ids.length ? row.branch_ids.map(Number) : null,
  is_active: row.is_active,
  updated_at: row.updated_at.toISOString(),
});

export const listCalendarMarks = async (from: string, to: string, db: Queryable = pool): Promise<CalendarDayRow[]> => {
  const { rows } = await db.query<MarkDbRow>(
    `SELECT id::text, day_date::text, kind, label, position_keys, branch_ids::text[] AS branch_ids, is_active, updated_at
       FROM attendance.vacation_calendar_days
      WHERE is_active AND day_date BETWEEN $1::date AND $2::date
      ORDER BY day_date, kind`,
    [from, to],
  );
  return rows.map(toMark);
};

/** Festivos activos del rango (fecha -> nombre). */
export const loadHolidayMap = async (from: string, to: string, db: Queryable = pool): Promise<Map<string, string>> => {
  const { rows } = await db.query<{ holiday_date: string; name: string }>(
    `SELECT holiday_date::text, name FROM attendance.holidays
      WHERE is_active AND holiday_date BETWEEN $1::date AND $2::date ORDER BY holiday_date`,
    [from, to],
  );
  return new Map(rows.map((row) => [row.holiday_date, row.name]));
};

/** Dias bloqueados junto a festivo dentro del rango (con un margen para festivos vecinos). */
export const loadAdjacentBlocks = async (from: string, to: string, db: Queryable = pool): Promise<Map<string, string>> => {
  const settings = await getAttendanceSettings();
  const holidays = await loadHolidayMap(addDays(from, -10), addDays(to, 10), db);
  const all = holidayAdjacentDays(holidays, settings.vacations_holiday_adjacent_days);
  return new Map([...all].filter(([date]) => date >= from && date <= to));
};

export interface CalendarDayInput {
  day_date: string;
  end_date?: string | undefined;
  kind: CalendarMarkKind;
  label: string;
  position_keys?: string[] | undefined;
  branch_ids?: number[] | undefined;
}

const MAX_RANGE_DAYS = 62;

/** Alta de uno o varios dias seguidos del catalogo (un renglon por dia). Devuelve los creados. */
export const createCalendarDays = async (input: CalendarDayInput, userId: string): Promise<CalendarDayRow[]> => {
  if (!MARK_KINDS.includes(input.kind)) invalid('Tipo de dia no valido.');
  const label = input.label.trim();
  if (label.length < 3) invalid('Escribe una descripcion (minimo 3 caracteres).');
  const end = input.end_date ?? input.day_date;
  if (end < input.day_date) invalid('La fecha final no puede ser anterior a la inicial.');
  const positionKeys =
    input.kind === 'position_blocked'
      ? [...new Set((input.position_keys ?? []).map(normalizePositionKey).filter((key): key is string => key !== null))]
      : null;
  if (input.kind === 'position_blocked' && (!positionKeys || positionKeys.length === 0)) {
    invalid('Elige al menos un puesto al que aplica el bloqueo.');
  }
  const dates: string[] = [];
  for (let date = input.day_date; date <= end; date = addDays(date, 1)) {
    dates.push(date);
    if (dates.length > MAX_RANGE_DAYS) invalid(`El rango no puede pasar de ${MAX_RANGE_DAYS} dias.`);
  }
  const branchIds = input.branch_ids && input.branch_ids.length ? input.branch_ids : null;
  const { rows } = await pool.query<MarkDbRow>(
    `INSERT INTO attendance.vacation_calendar_days (day_date, kind, label, position_keys, branch_ids, created_by_user_id, updated_by_user_id)
     SELECT d::date, $2, $3, $4::text[], $5::bigint[], $6, $6
       FROM unnest($1::date[]) AS d
      WHERE NOT EXISTS (
        SELECT 1 FROM attendance.vacation_calendar_days x WHERE x.day_date = d::date AND x.kind = $2 AND x.is_active)
     RETURNING id::text, day_date::text, kind, label, position_keys, branch_ids::text[] AS branch_ids, is_active, updated_at`,
    [dates, input.kind, label, positionKeys, branchIds, userId],
  );
  return rows.map(toMark);
};

/** Baja logica de un dia del catalogo (no se borra: queda inactivo). */
export const deactivateCalendarDay = async (id: number, userId: string): Promise<CalendarDayRow> => {
  const { rows } = await pool.query<MarkDbRow>(
    `UPDATE attendance.vacation_calendar_days SET is_active = FALSE, updated_by_user_id = $2, updated_at = NOW()
      WHERE id = $1 AND is_active
      RETURNING id::text, day_date::text, kind, label, position_keys, branch_ids::text[] AS branch_ids, is_active, updated_at`,
    [id, userId],
  );
  const row = rows[0];
  if (!row) return notFound('Dia del catalogo no encontrado o ya retirado.');
  return toMark(row);
};

/** Baja logica de varios dias del catalogo en una sola operacion (un rango completo). */
export const deactivateCalendarDays = async (ids: number[], userId: string): Promise<CalendarDayRow[]> => {
  const { rows } = await pool.query<MarkDbRow>(
    `UPDATE attendance.vacation_calendar_days SET is_active = FALSE, updated_by_user_id = $2, updated_at = NOW()
      WHERE id = ANY($1::bigint[]) AND is_active
      RETURNING id::text, day_date::text, kind, label, position_keys, branch_ids::text[] AS branch_ids, is_active, updated_at`,
    [[...new Set(ids)], userId],
  );
  if (rows.length === 0) return notFound('Dias del catalogo no encontrados o ya retirados.');
  return rows.map(toMark);
};

export interface MonthGridDay {
  date: string;
  holiday: string | null;
  adjacent: string | null;
  marks: Array<Pick<CalendarMark, 'kind' | 'label' | 'positionKeys' | 'branchIds'>>;
}

/** Dias del rango con su clasificacion (para pintar el calendario del REH-REG-014). */
export const buildCalendarGrid = async (from: string, to: string, db: Queryable = pool): Promise<MonthGridDay[]> => {
  const holidays = await loadHolidayMap(from, to, db);
  const adjacent = await loadAdjacentBlocks(from, to, db);
  const marks = await listCalendarMarks(from, to, db);
  const byDate = new Map<string, CalendarDayRow[]>();
  marks.forEach((mark) => byDate.set(mark.date, [...(byDate.get(mark.date) ?? []), mark]));
  const days: MonthGridDay[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    days.push({
      date,
      holiday: holidays.get(date) ?? null,
      adjacent: adjacent.get(date) ?? null,
      marks: (byDate.get(date) ?? []).map((mark) => ({ kind: mark.kind, label: mark.label, positionKeys: mark.positionKeys, branchIds: mark.branchIds })),
    });
  }
  return days;
};

/**
 * Puestos del catalogo (rh_positions) para elegir a quien aplica un bloqueo o
 * un cupo por puesto. La clave es el codigo normalizado y se compara con el
 * puesto principal de cada colaborador.
 */
export const listPositionKeys = async (): Promise<Array<{ id: number; key: string; label: string; employees: number }>> => {
  const { rows } = await pool.query<{ id: string; code: string; name: string; employees: number }>(
    `SELECT p.id::text, p.code, p.name,
            (SELECT COUNT(*) FROM public.employees e WHERE e.is_active AND e.primary_position_id = p.id)::int AS employees
       FROM public.rh_positions p
      WHERE p.is_active
      ORDER BY p.sort_order NULLS LAST, p.code`,
  );
  return rows
    .map((row) => ({ id: Number(row.id), key: normalizePositionKey(row.code) ?? '', label: `${row.code} · ${row.name}`, employees: row.employees }))
    .filter((row) => row.key !== '');
};
