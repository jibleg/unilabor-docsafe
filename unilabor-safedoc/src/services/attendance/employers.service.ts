import pool from '../../config/db';
import type { AssignEmployerInput, EmployerAssignment, EmployerInput } from '../../schemas/attendance/employers.schema';
import { withTransaction, type Queryable } from '../../utils/transaction';
import { conflict, invalid, notFound } from './attendance-errors';
import { addDays } from './engine/time';
import type { PersonType } from './identity';

/** Patrones de UNILABOR y el patron de cada colaborador, con vigencia. */

export interface Employer {
  id: number;
  person_type: PersonType;
  legal_name: string;
  tax_id: string;
  employer_registration: string | null;
  is_active: boolean;
  /** Colaboradores activos que lo tienen como patron actual o proximo. */
  employee_count: number;
}

const EMPLOYER_SELECT = `
  SELECT p.id::int AS id, p.person_type, p.legal_name, p.tax_id, p.employer_registration, p.is_active,
         (SELECT COUNT(*)::int FROM attendance.employee_employers ee JOIN public.employees e ON e.id = ee.employee_id
           WHERE ee.employer_id = p.id AND ee.end_date IS NULL AND e.is_active) AS employee_count
    FROM attendance.employers p`;

export const listEmployers = async (db: Queryable = pool): Promise<Employer[]> =>
  (await db.query<Employer>(`${EMPLOYER_SELECT} ORDER BY p.is_active DESC, p.legal_name`)).rows;

const getEmployer = async (id: number, db: Queryable): Promise<Employer> =>
  (await db.query<Employer>(`${EMPLOYER_SELECT} WHERE p.id = $1`, [id])).rows[0] ?? notFound('Patrón no encontrado.');

const failIfDuplicated = (error: unknown): never => {
  if ((error as { code?: string })?.code === '23505') conflict('Ya existe un patrón con ese RFC.');
  throw error;
};

export const createEmployer = async (input: EmployerInput, userId: string, db: Queryable = pool): Promise<Employer> => {
  const { rows } = await db
    .query<{ id: number }>(
      `INSERT INTO attendance.employers (person_type, legal_name, tax_id, employer_registration, is_active, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id::int AS id`,
      [input.person_type, input.legal_name, input.tax_id, input.employer_registration, input.is_active, userId],
    )
    .catch(failIfDuplicated);
  return getEmployer(rows[0]!.id, db);
};

export const updateEmployer = async (id: number, input: EmployerInput, db: Queryable = pool): Promise<Employer> => {
  const current = await getEmployer(id, db);
  if (current.is_active && !input.is_active && current.employee_count > 0) {
    conflict(`No se puede desactivar: ${current.employee_count} colaborador(es) lo tienen como patrón.`);
  }
  await db
    .query(
      `UPDATE attendance.employers
          SET person_type = $2, legal_name = $3, tax_id = $4, employer_registration = $5, is_active = $6, updated_at = NOW()
        WHERE id = $1`,
      [id, input.person_type, input.legal_name, input.tax_id, input.employer_registration, input.is_active],
    )
    .catch(failIfDuplicated);
  return getEmployer(id, db);
};

const assertActiveEmployer = async (db: Queryable, id: number): Promise<void> => {
  if (!(await getEmployer(id, db)).is_active) invalid('El patrón está inactivo.');
};

/**
 * Pone el patron de un colaborador desde una fecha. Si la fecha es posterior al
 * inicio del actual, cierra el actual el dia anterior y abre otro tramo. Si es
 * igual o anterior, corrige el tramo actual (captura equivocada), sin invadir el
 * tramo previo. Devuelve false si no habia nada que cambiar. Dentro de una transaccion.
 */
export const setEmployeeEmployer = async (
  db: Queryable,
  employeeId: number,
  { employer_id: employerId, start_date: startDate }: EmployerAssignment,
  userId: string,
): Promise<boolean> => {
  const { rows } = await db.query<{ id: string; employer_id: number; start_date: string }>(
    `SELECT id::text AS id, employer_id::int AS employer_id, start_date::text AS start_date
       FROM attendance.employee_employers WHERE employee_id = $1 ORDER BY start_date DESC LIMIT 2 FOR UPDATE`,
    [employeeId],
  );
  const [current, previous] = rows;
  if (current && current.employer_id === employerId && current.start_date <= startDate) return false;

  if (!current || startDate > current.start_date) {
    if (current) {
      await db.query('UPDATE attendance.employee_employers SET end_date = $2::date, updated_at = NOW() WHERE id = $1', [
        current.id,
        addDays(startDate, -1),
      ]);
    }
    await db.query(
      'INSERT INTO attendance.employee_employers (employee_id, employer_id, start_date, created_by_user_id) VALUES ($1, $2, $3::date, $4)',
      [employeeId, employerId, startDate, userId],
    );
    return true;
  }

  if (previous && startDate <= previous.start_date) conflict(`Ya tiene otro patrón desde el ${previous.start_date}; usa una fecha posterior.`);
  if (previous) {
    await db.query('UPDATE attendance.employee_employers SET end_date = $2::date, updated_at = NOW() WHERE id = $1', [
      previous.id,
      addDays(startDate, -1),
    ]);
  }
  await db.query('UPDATE attendance.employee_employers SET employer_id = $2, start_date = $3::date, updated_at = NOW() WHERE id = $1', [
    current.id,
    employerId,
    startDate,
  ]);
  return true;
};

/** Patron para un colaborador ya bloqueado por quien llama (ficha). */
export const assignEmployerTo = async (db: Queryable, employeeId: number, assignment: EmployerAssignment, userId: string): Promise<boolean> => {
  await assertActiveEmployer(db, assignment.employer_id);
  return setEmployeeEmployer(db, employeeId, assignment, userId);
};

/** Patron para varios colaboradores: se guardan todos o ninguno. Devuelve los que cambiaron. */
export const assignEmployer = async (input: AssignEmployerInput, userId: string): Promise<number[]> =>
  withTransaction(async (client) => {
    await assertActiveEmployer(client, input.employer_id);
    const ids = [...new Set(input.employee_ids)].sort((a, b) => a - b);
    const { rows } = await client.query<{ id: number; full_name: string }>(
      'SELECT id::int AS id, full_name FROM public.employees WHERE id = ANY($1::bigint[]) AND is_active ORDER BY id FOR UPDATE',
      [ids],
    );
    if (rows.length !== ids.length) invalid('Hay colaboradores inexistentes o inactivos en la selección.');
    const changed: number[] = [];
    for (const employee of rows) {
      try {
        if (await setEmployeeEmployer(client, employee.id, input, userId)) changed.push(employee.id);
      } catch (error) {
        const message = (error as { publicMessage?: string }).publicMessage;
        if (message) conflict(`${employee.full_name}: ${message}`);
        throw error;
      }
    }
    return changed;
  });
