import type { Queryable } from '../../../utils/transaction';
import { invalid } from '../attendance-errors';
import { contiguousRanges } from '../engine/vacation-rules';
import { applyIncidentEffects } from '../incidents.service';
import { getWorkingDaySet } from '../working-days.service';

/**
 * Aplica lo aprobado a las incidencias: los dias que se agregan nacen como
 * incidencias "Vacaciones" autorizadas ligadas a la solicitud; los que se quitan
 * cancelan la incidencia que los contiene y la vuelven a crear sin esos dias.
 * Nada se borra: la incidencia original queda cancelada con la nota del folio.
 */

export interface TypeIds {
  vacation: number;
  companyRest: number;
}

export const loadTypeIds = async (db: Queryable): Promise<TypeIds> => {
  const { rows } = await db.query<{ code: string; id: string }>(
    "SELECT code, id::text FROM attendance.incident_types WHERE code IN ('vacation', 'company_rest')",
  );
  const byCode = new Map(rows.map((row) => [row.code, Number(row.id)]));
  const vacation = byCode.get('vacation');
  const companyRest = byCode.get('company_rest');
  if (!vacation || !companyRest) return invalid('Faltan los tipos de incidencia "Vacaciones" o "Descanso concedido".');
  return { vacation, companyRest };
};

export interface AffectedRange {
  employeeId: number;
  from: string;
  to: string;
}

interface CreateInput {
  employeeId: number;
  requestId: number | null;
  typeId: number;
  dates: readonly string[];
  userId: string;
  reason: string;
  notes: string | null;
}

/** Crea una incidencia autorizada por cada rango continuo de fechas. Devuelve cuantas creo. */
export const createVacationIncidents = async (db: Queryable, input: CreateInput): Promise<number> => {
  if (input.dates.length === 0) return 0;
  const ranges = contiguousRanges(input.dates);
  const working = await getWorkingDaySet(input.employeeId, ranges[0]![0], ranges[ranges.length - 1]![1], db);
  let created = 0;
  for (const [start, end] of ranges) {
    let days = 0;
    for (const date of input.dates) if (date >= start && date <= end && working.has(date)) days += 1;
    await db.query(
      `INSERT INTO attendance.incidents
         (employee_id, incident_type_id, start_date, end_date, days, reason, incident_status,
          captured_by_user_id, authorized_by_user_id, authorized_at, authorization_notes, vacation_request_id)
       VALUES ($1, $2, $3::date, $4::date, $5, $6, 'authorized', $7, $7, NOW(), $8, $9)`,
      [input.employeeId, input.typeId, start, end, days, input.reason, input.userId, input.notes, input.requestId],
    );
    created += 1;
  }
  return created;
};

interface IncidentToSplit {
  id: string;
  incident_type_id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  vacation_request_id: string | null;
  authorization_notes: string | null;
}

/**
 * Quita fechas de las vacaciones autorizadas del colaborador: cancela cada
 * incidencia afectada y vuelve a crear los tramos que quedan. Devuelve el rango tocado.
 */
export const removeVacationDays = async (
  db: Queryable,
  employeeId: number,
  dates: readonly string[],
  userId: string,
  folio: string,
): Promise<AffectedRange | null> => {
  if (dates.length === 0) return null;
  const removing = new Set(dates);
  const sorted = [...removing].sort();
  const { rows } = await db.query<IncidentToSplit>(
    `SELECT i.id::text, i.incident_type_id::text, i.start_date::text AS start_date, i.end_date::text AS end_date, i.reason,
            i.vacation_request_id::text, i.authorization_notes
       FROM attendance.incidents i JOIN attendance.incident_types t ON t.id = i.incident_type_id
      WHERE i.employee_id = $1 AND i.incident_status = 'authorized' AND t.deducts_vacation AND NOT t.is_hourly
        AND i.start_date <= $3::date AND i.end_date >= $2::date
      FOR UPDATE OF i`,
    [employeeId, sorted[0], sorted[sorted.length - 1]],
  );
  let from = sorted[0]!;
  let to = sorted[sorted.length - 1]!;
  for (const incident of rows) {
    const covered: string[] = [];
    const keep: string[] = [];
    for (let date = incident.start_date; date <= incident.end_date; date = nextDay(date)) {
      (removing.has(date) ? covered : keep).push(date);
    }
    if (covered.length === 0) continue;
    if (incident.start_date < from) from = incident.start_date;
    if (incident.end_date > to) to = incident.end_date;
    await db.query(
      `UPDATE attendance.incidents
          SET incident_status = 'cancelled', updated_at = NOW(),
              authorization_notes = CONCAT_WS(' | ', authorization_notes, $2::text)
        WHERE id = $1`,
      [incident.id, `Dias quitados por ${folio}`],
    );
    if (keep.length) {
      await createVacationIncidents(db, {
        employeeId,
        requestId: incident.vacation_request_id === null ? null : Number(incident.vacation_request_id),
        typeId: Number(incident.incident_type_id),
        dates: keep,
        userId,
        reason: incident.reason ?? folio,
        notes: `Tramo restante tras ${folio}`,
      });
    }
  }
  return { employeeId, from, to };
};

const nextDay = (date: string): string => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return next.toISOString().slice(0, 10);
};

/** Recalculo de dias y saldos tras aplicar cambios (best-effort, fuera de la transaccion). */
export const applyEffects = async (ranges: ReadonlyArray<AffectedRange | null>): Promise<void> => {
  for (const range of ranges) {
    if (!range) continue;
    await applyIncidentEffects({ employeeId: range.employeeId, startDate: range.from, endDate: range.to, deductsVacation: true });
  }
};
