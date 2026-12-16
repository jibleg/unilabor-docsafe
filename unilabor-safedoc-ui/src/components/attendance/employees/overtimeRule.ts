import type { EmployeeOvertimeRule } from '../../../api/service.api-attendance-employees';

export const OVERTIME_RULES: ReadonlyArray<[EmployeeOvertimeRule, string]> = [
  ['global', 'Usar regla global'],
  ['authorized', 'Solo autorizadas'],
  ['automatic', 'Automáticas'],
];

export const overtimeRuleLabel = (rule: EmployeeOvertimeRule): string => OVERTIME_RULES.find(([value]) => value === rule)?.[1] ?? rule;
