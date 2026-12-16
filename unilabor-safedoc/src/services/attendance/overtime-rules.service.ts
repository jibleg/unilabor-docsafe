import { sqlTimeZone } from '../../config/db-timezone';
import type { Queryable } from '../../utils/transaction';
import { invalid } from './attendance-errors';
import type { AttendanceSettings, OvertimeRule } from './engine/settings';
import { addDays, type DateString } from './engine/time';
import { todayInZone } from './timezone';

/**
 * Regla de horas extra con vigencia. La propia del colaborador manda; si no
 * tiene (o la regreso a 'global') vale la global de ese dia, tomada del
 * historial de parametros: cambiarla no altera dias anteriores.
 */

export type EmployeeOvertimeRule = OvertimeRule | 'global';
export type OvertimeRuleResolver = (employeeId: number, date: DateString) => OvertimeRule;

export interface OwnRule {
  rule: EmployeeOvertimeRule;
  startDate: DateString;
}

export interface GlobalRuleChange {
  previous: OvertimeRule;
  value: OvertimeRule;
  date: DateString;
}

/** Global vigente en una fecha. `changes` va de la mas antigua a la mas reciente. */
export const globalRuleOn = (changes: readonly GlobalRuleChange[], current: OvertimeRule, date: DateString): OvertimeRule => {
  const first = changes[0];
  if (!first) return current;
  let rule = first.previous;
  for (const change of changes) if (change.date <= date) rule = change.value;
  return rule;
};

/** Regla propia vigente en una fecha. `rules` va de la mas reciente a la mas antigua. */
export const ownRuleOn = (rules: readonly OwnRule[], date: DateString): EmployeeOvertimeRule =>
  rules.find((rule) => rule.startDate <= date)?.rule ?? 'global';

export const loadOvertimeRules = async (
  db: Queryable,
  employeeIds: readonly number[],
  settings: AttendanceSettings,
): Promise<OvertimeRuleResolver> => {
  const own = await db.query<{ employee_id: number; rule: EmployeeOvertimeRule; start_date: string }>(
    `SELECT employee_id::int AS employee_id, overtime_rule AS rule, start_date::text AS start_date
       FROM attendance.employee_overtime_rules WHERE employee_id = ANY($1::bigint[])
      ORDER BY employee_id, start_date DESC, id DESC`,
    [employeeIds],
  );
  const changes = await db.query<GlobalRuleChange>(
    `SELECT previous_value #>> '{}' AS previous, new_value #>> '{}' AS value, (changed_at AT TIME ZONE $1)::date::text AS date
       FROM attendance.setting_changes WHERE setting_key = 'overtime_rule' ORDER BY changed_at, id`,
    [sqlTimeZone(settings.timezone)],
  );
  const byEmployee = new Map<number, OwnRule[]>();
  for (const row of own.rows) {
    const list = byEmployee.get(row.employee_id) ?? [];
    list.push({ rule: row.rule, startDate: row.start_date });
    byEmployee.set(row.employee_id, list);
  }
  return (employeeId, date) => {
    const rule = ownRuleOn(byEmployee.get(employeeId) ?? [], date);
    return rule === 'global' ? globalRuleOn(changes.rows, settings.overtime_rule, date) : rule;
  };
};

/** Regla propia de hoy o la proxima ya capturada, para la ficha. */
export const OVERTIME_RULE_SELECT = `(SELECT json_build_object('rule', r.overtime_rule, 'start_date', r.start_date::text)
  FROM attendance.employee_overtime_rules r WHERE r.employee_id = e.id ORDER BY r.start_date DESC, r.id DESC LIMIT 1)`;

/**
 * Cambia la regla del colaborador desde una fecha, de hoy en adelante: los dias
 * anteriores conservan la suya. Devuelve false si ya la tenia.
 */
export const setEmployeeOvertimeRule = async (
  db: Queryable,
  employeeId: number,
  input: { rule: EmployeeOvertimeRule; start_date: DateString },
  settings: AttendanceSettings,
  userId: string,
): Promise<boolean> => {
  const today = todayInZone(settings.timezone);
  const { rows } = await db.query<{ rule: EmployeeOvertimeRule; start_date: string }>(
    `SELECT overtime_rule AS rule, start_date::text AS start_date FROM attendance.employee_overtime_rules
      WHERE employee_id = $1 ORDER BY start_date DESC, id DESC LIMIT 1`,
    [employeeId],
  );
  const latest = rows[0];
  if (!latest && input.rule === 'global') return false;
  if (latest && latest.rule === input.rule && latest.start_date <= input.start_date) return false;
  if (input.start_date < today) invalid('La regla de horas extra aplica desde hoy o una fecha posterior.');
  if (input.start_date > addDays(today, 366)) invalid('La fecha de la regla de horas extra no puede pasar de un año.');
  if (latest && input.start_date < latest.start_date) invalid(`Ya hay una regla de horas extra desde el ${latest.start_date}; usa esa fecha o una posterior.`);
  await db.query(
    'INSERT INTO attendance.employee_overtime_rules (employee_id, overtime_rule, start_date, created_by_user_id) VALUES ($1, $2, $3::date, $4)',
    [employeeId, input.rule, input.start_date, userId],
  );
  return true;
};
