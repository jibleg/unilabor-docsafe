import pool from '../../../config/db';
import { withTransaction } from '../../../utils/transaction';
import { conflict, invalid, notFound } from '../attendance-errors';
import { attendanceToday } from '../vacation-periods.service';
import { semesterLabel } from './semesters.service';

/**
 * Dias de cupo que RH mueve entre los dos semestres del mismo año (decision de
 * RH, 04-dic-2026): por razones operativas, sin tope y solo entre semestres que
 * aun no terminan. Es atribucion de RH previa a publicar el calendario: no se
 * avisa al colaborador. Cada movimiento queda con su motivo; no se borra, se
 * cancela. El cupo efectivo lo suma loadAllotmentStatus (transfer_days).
 */

export interface AllotmentTransfer {
  id: number;
  employee_id: number;
  year: number;
  from_semester_id: number;
  from_label: string;
  to_semester_id: number;
  to_label: string;
  days: number;
  reason: string;
  created_by_name: string | null;
  created_at: string;
  cancelled_at: string | null;
  cancelled_by_name: string | null;
  cancel_reason: string | null;
}

interface TransferRow {
  id: string; employee_id: string; year: number; from_semester_id: string; from_half: number; to_semester_id: string; to_half: number;
  days: number; reason: string; created_by_name: string | null; created_at: Date; cancelled_at: Date | null;
  cancelled_by_name: string | null; cancel_reason: string | null;
}

const SELECT_TRANSFER = `
  SELECT x.id::text, x.employee_id::text, x.year, x.from_semester_id::text, fs.half AS from_half,
         x.to_semester_id::text, ts.half AS to_half, x.days::float8, x.reason,
         cu.full_name AS created_by_name, x.created_at, x.cancelled_at, ku.full_name AS cancelled_by_name, x.cancel_reason
    FROM attendance.vacation_allotment_transfers x
    JOIN attendance.vacation_semesters fs ON fs.id = x.from_semester_id
    JOIN attendance.vacation_semesters ts ON ts.id = x.to_semester_id
    LEFT JOIN public.users cu ON cu.id = x.created_by_user_id
    LEFT JOIN public.users ku ON ku.id = x.cancelled_by_user_id`;

const toTransfer = (row: TransferRow): AllotmentTransfer => ({
  id: Number(row.id),
  employee_id: Number(row.employee_id),
  year: row.year,
  from_semester_id: Number(row.from_semester_id),
  from_label: semesterLabel(row.year, row.from_half),
  to_semester_id: Number(row.to_semester_id),
  to_label: semesterLabel(row.year, row.to_half),
  days: row.days,
  reason: row.reason,
  created_by_name: row.created_by_name,
  created_at: row.created_at.toISOString(),
  cancelled_at: row.cancelled_at ? row.cancelled_at.toISOString() : null,
  cancelled_by_name: row.cancelled_by_name,
  cancel_reason: row.cancel_reason,
});

/** Movimientos del colaborador (vigentes y cancelados), el mas reciente primero. */
export const listEmployeeTransfers = async (employeeId: number): Promise<AllotmentTransfer[]> => {
  const { rows } = await pool.query<TransferRow>(`${SELECT_TRANSFER} WHERE x.employee_id = $1 ORDER BY x.created_at DESC, x.id DESC`, [employeeId]);
  return rows.map(toTransfer);
};

interface SemesterBasis { id: string; year: number; half: number; end_date: string }

/** Los dos semestres deben ser del mismo año y no haber terminado. */
const assertMovable = (from: SemesterBasis, to: SemesterBasis, today: string): void => {
  if (from.year !== to.year) invalid('Solo se mueven dias entre los dos semestres del mismo año.');
  if (from.end_date < today || to.end_date < today) {
    invalid('Solo se mueven dias entre semestres vigentes: uno de los dos ya termino.');
  }
};

export interface TransferInput {
  employeeId: number;
  fromSemesterId: number;
  toSemesterId: number;
  days: number;
  reason: string;
  userId: string;
}

export const createTransfer = async (input: TransferInput): Promise<AllotmentTransfer> => {
  if (input.fromSemesterId === input.toSemesterId) invalid('Elige semestres distintos.');
  const reason = input.reason.trim();
  if (reason.length < 5) invalid('Escribe el motivo del movimiento (minimo 5 caracteres).');
  const today = await attendanceToday();
  const id = await withTransaction(async (client) => {
    const semesters = await client.query<SemesterBasis>(
      'SELECT id::text, year, half, end_date::text FROM attendance.vacation_semesters WHERE id = ANY($1::bigint[])',
      [[input.fromSemesterId, input.toSemesterId]],
    );
    const from = semesters.rows.find((row) => Number(row.id) === input.fromSemesterId);
    const to = semesters.rows.find((row) => Number(row.id) === input.toSemesterId);
    if (!from || !to) return notFound('Semestre no encontrado.');
    assertMovable(from, to, today);
    const allotments = await client.query<{ semester_id: string }>(
      'SELECT semester_id::text FROM attendance.vacation_allotments WHERE employee_id = $1 AND semester_id = ANY($2::bigint[])',
      [input.employeeId, [input.fromSemesterId, input.toSemesterId]],
    );
    if (allotments.rows.length < 2) {
      conflict(`El colaborador aun no tiene cupo en los dos semestres de ${from.year}: pulsa «Calcular vacaciones» para el año.`);
    }
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO attendance.vacation_allotment_transfers (employee_id, year, from_semester_id, to_semester_id, days, reason, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id::text`,
      [input.employeeId, from.year, input.fromSemesterId, input.toSemesterId, input.days, reason, input.userId],
    );
    return Number(rows[0]!.id);
  });
  return getTransfer(id);
};

const getTransfer = async (id: number): Promise<AllotmentTransfer> => {
  const { rows } = await pool.query<TransferRow>(`${SELECT_TRANSFER} WHERE x.id = $1`, [id]);
  const row = rows[0];
  if (!row) return notFound('Movimiento no encontrado.');
  return toTransfer(row);
};

/** Cancela un movimiento (no se borra): solo mientras los dos semestres sigan vigentes. */
export const cancelTransfer = async (id: number, reason: string, userId: string): Promise<AllotmentTransfer> => {
  const text = reason.trim();
  if (text.length < 5) invalid('Escribe el motivo de la cancelacion (minimo 5 caracteres).');
  const transfer = await getTransfer(id);
  if (transfer.cancelled_at) conflict('El movimiento ya esta cancelado.');
  const semesters = await pool.query<SemesterBasis>(
    'SELECT id::text, year, half, end_date::text FROM attendance.vacation_semesters WHERE id = ANY($1::bigint[])',
    [[transfer.from_semester_id, transfer.to_semester_id]],
  );
  const from = semesters.rows.find((row) => Number(row.id) === transfer.from_semester_id)!;
  const to = semesters.rows.find((row) => Number(row.id) === transfer.to_semester_id)!;
  assertMovable(from, to, await attendanceToday());
  await pool.query(
    `UPDATE attendance.vacation_allotment_transfers
        SET cancelled_at = NOW(), cancelled_by_user_id = $2, cancel_reason = $3
      WHERE id = $1 AND cancelled_at IS NULL`,
    [id, userId, text],
  );
  return getTransfer(id);
};
