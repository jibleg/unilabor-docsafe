import { withTransaction } from '../../../utils/transaction';
import { conflict, invalid, notFound } from '../attendance-errors';
import type { VacationRequestKind } from '../engine/vacation-rules';
import { applyEffects, createVacationIncidents, loadTypeIds, removeVacationDays, type AffectedRange } from './apply.service';
import { evaluateEmployeeDraft, loadEmployeeVacationDays } from './context.service';
import { notify } from './notices.service';
import { KIND_LABELS } from './requests.service';
import { attendanceToday } from '../vacation-periods.service';

/**
 * Resolucion de RH de una solicitud o cambio: aprueba completa, aprueba parcial
 * (dia por dia) o rechaza. La resolucion de RH es final (el DG firma solo la
 * calendarizacion). Exceder el cupo del semestre exige marcarlo como adelanto.
 */

export interface DayDecision {
  date: string;
  operation: 'add' | 'remove';
  approve: boolean;
}

export interface ResolveInput {
  requestId: number;
  decisions: DayDecision[];
  notes: string | null;
  advance: boolean;
  userId: string;
}

export interface ResolveResult {
  status: 'approved' | 'partially_approved' | 'rejected';
  approved_days: number;
  warnings: string[];
}

interface RequestRow {
  id: string;
  folio: string;
  employee_id: string;
  semester_id: string | null;
  kind: VacationRequestKind;
  status: string;
}

interface DayRow {
  day_date: string;
  operation: 'add' | 'remove';
  is_working_day: boolean;
}

export const resolveRequest = async (input: ResolveInput): Promise<ResolveResult> => {
  const notes = input.notes?.trim() || null;
  const ranges: AffectedRange[] = [];
  const outcome = await withTransaction(async (client) => {
    const found = await client.query<RequestRow>(
      `SELECT id::text, folio, employee_id::text, semester_id::text, kind, status
         FROM attendance.vacation_requests WHERE id = $1 FOR UPDATE`,
      [input.requestId],
    );
    const request = found.rows[0];
    if (!request) return notFound('Solicitud no encontrada.');
    if (request.status !== 'submitted') conflict('La solicitud ya fue resuelta o retirada.');
    const employeeId = Number(request.employee_id);
    await client.query('SELECT pg_advisory_xact_lock(7102, $1::int)', [employeeId]);

    const daysResult = await client.query<DayRow>(
      'SELECT day_date::text, operation, is_working_day FROM attendance.vacation_request_days WHERE request_id = $1 ORDER BY day_date',
      [input.requestId],
    );
    const days = daysResult.rows;
    const decisionOf = new Map(input.decisions.map((decision) => [`${decision.operation}:${decision.date}`, decision.approve]));
    const missing = days.filter((day) => !decisionOf.has(`${day.operation}:${day.day_date}`));
    if (missing.length) invalid('Decide cada dia de la solicitud (aprobar o no aprobar).');

    const approvedAdds = days.filter((day) => day.operation === 'add' && decisionOf.get(`add:${day.day_date}`));
    const approvedRemoves = days.filter((day) => day.operation === 'remove' && decisionOf.get(`remove:${day.day_date}`));
    const approvedCount = approvedAdds.length + approvedRemoves.length;
    const status: ResolveResult['status'] =
      approvedCount === 0 ? 'rejected' : approvedCount === days.length ? 'approved' : 'partially_approved';
    if (status !== 'approved' && (!notes || notes.length < 5)) {
      invalid('Escribe el motivo de la resolucion (minimo 5 caracteres) cuando no se aprueba todo.');
    }

    const today = await attendanceToday();
    const warnings: string[] = [];
    if (approvedCount > 0) {
      const pastAdds = approvedAdds.filter((day) => day.day_date <= today);
      if (pastAdds.length) warnings.push(`Se aprobaron ${pastAdds.length} dia(s) que ya pasaron: quedan registrados como vacaciones tomadas.`);
      const pastRemoves = approvedRemoves.filter((day) => day.day_date <= today);
      if (pastRemoves.length) invalid('No se pueden quitar dias que ya se disfrutaron.');
      const sorted = days.map((day) => day.day_date).sort();
      const current = await loadEmployeeVacationDays(employeeId, sorted[0]!, sorted[sorted.length - 1]!, client);
      const removing = new Set(approvedRemoves.map((day) => day.day_date));
      const clash = approvedAdds.filter((day) => (current.approved.has(day.day_date) && !removing.has(day.day_date)) || current.collective.has(day.day_date));
      if (clash.length) invalid('Algunos dias aprobados ya son vacaciones del colaborador: desmarcalos.');
      const notApproved = approvedRemoves.filter((day) => !current.approved.has(day.day_date));
      if (notApproved.length) invalid('Algunos dias a quitar ya no son vacaciones aprobadas: desmarcalos.');

      // Cupo: lo aprobado sobre lo disponible solo como adelanto expreso.
      const context = await evaluateEmployeeDraft(
        {
          employeeId,
          kind: request.kind,
          addDays: approvedAdds.map((day) => day.day_date),
          removeDays: approvedRemoves.map((day) => day.day_date),
          excludeRequestId: input.requestId,
        },
        client,
      );
      const net = context.evaluation.net_days;
      // available_days ya descuenta lo pendiente, incluida esta misma solicitud: se suma de vuelta.
      const selfPending = await client.query<{ requested_days: number }>(
        'SELECT GREATEST(requested_days, 0)::float8 AS requested_days FROM attendance.vacation_requests WHERE id = $1',
        [input.requestId],
      );
      const free = context.allotment.available_days + (selfPending.rows[0]?.requested_days ?? 0);
      if (net > free && !input.advance) {
        conflict(`Lo aprobado (${net} dias) excede el cupo disponible del semestre (${Math.max(0, free)}): marca "Autorizar como adelanto" para continuar.`);
      }
      warnings.push(...context.evaluation.warnings.filter((warning) => !warning.includes('cupo disponible del semestre')));
    }

    const approvedWorking =
      approvedAdds.filter((day) => day.is_working_day).length - approvedRemoves.filter((day) => day.is_working_day).length;
    await client.query(
      `UPDATE attendance.vacation_request_days d SET decision = CASE WHEN v.approve THEN 'approved' ELSE 'rejected' END
         FROM unnest($2::date[], $3::text[], $4::boolean[]) AS v(day, op, approve)
        WHERE d.request_id = $1 AND d.day_date = v.day AND d.operation = v.op`,
      [
        input.requestId,
        days.map((day) => day.day_date),
        days.map((day) => day.operation),
        days.map((day) => Boolean(decisionOf.get(`${day.operation}:${day.day_date}`))),
      ],
    );
    await client.query(
      `UPDATE attendance.vacation_requests
          SET status = $2, approved_days = $3, resolved_by_user_id = $4, resolved_at = NOW(), resolution_notes = $5,
              advance_authorized = $6, updated_at = NOW()
        WHERE id = $1`,
      [input.requestId, status, approvedWorking, input.userId, notes, input.advance],
    );

    if (approvedRemoves.length) {
      const removed = await removeVacationDays(client, employeeId, approvedRemoves.map((day) => day.day_date), input.userId, request.folio);
      if (removed) ranges.push(removed);
    }
    if (approvedAdds.length) {
      const types = await loadTypeIds(client);
      const dates = approvedAdds.map((day) => day.day_date);
      await createVacationIncidents(client, {
        employeeId, requestId: input.requestId, typeId: types.vacation, dates, userId: input.userId,
        reason: request.folio, notes: notes ?? `${KIND_LABELS[request.kind]} aprobada por RH`,
      });
      ranges.push({ employeeId, from: dates[0]!, to: dates[dates.length - 1]! });
    }
    return { status, approvedWorking, warnings, employeeId, request };
  });

  await applyEffects(ranges);
  const label = KIND_LABELS[outcome.request.kind].toLowerCase();
  const verdict =
    outcome.status === 'approved' ? 'fue aprobada' : outcome.status === 'rejected' ? 'no fue aprobada' : 'fue aprobada de forma parcial';
  await notify({
    employeeId: outcome.employeeId,
    requestId: input.requestId,
    semesterId: outcome.request.semester_id === null ? null : Number(outcome.request.semester_id),
    kind: outcome.request.kind === 'request' ? 'request_resolved' : 'change_resolved',
    title: `Tu ${label} ${outcome.request.folio} ${verdict}`,
    body:
      `Recursos Humanos resolvió tu ${label} ${outcome.request.folio}: ${verdict}.` +
      (outcome.status !== 'rejected' ? ` Días autorizados: ${outcome.approvedWorking}.` : '') +
      (notes ? ` Motivo: ${notes}.` : ''),
  });
  return { status: outcome.status, approved_days: outcome.approvedWorking, warnings: outcome.warnings };
};
