/**
 * Dias laborables de una solicitud que RH aun no resuelve (agregar - quitar,
 * nunca negativo). Una solicitud sigue 'submitted' mientras le queden dias
 * pendientes: los ya autorizados cuentan como usados, no como pendientes.
 */
export const pendingDaysSql = (requestAlias: string): string =>
  `GREATEST((SELECT COALESCE(SUM(CASE WHEN pd.operation = 'add' THEN 1 ELSE -1 END), 0)
               FROM attendance.vacation_request_days pd
              WHERE pd.request_id = ${requestAlias}.id AND pd.decision = 'pending' AND pd.is_working_day), 0)`;
