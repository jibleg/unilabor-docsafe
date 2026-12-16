import pool from '../../config/db';
import type { Queryable } from '../../utils/transaction';
import { conflict, invalid, notFound } from './attendance-errors';

/**
 * Numero de empleado = 2 digitos de la sucursal + 4 de consecutivo propio de esa sucursal (ej. 020075).
 * El prefijo es la posicion en el alfabeto de la letra de la unidad: A Centro 01, B CIDE 02, D Lomas 04,
 * E San Jose 05, F Salto de Agua 06, G Intermedica 07. Una sucursal nueva con letra H recibe 08 sin tocar codigo.
 */
const SEQUENCE_DIGITS = 4;
const MAX_SEQUENCE = 10 ** SEQUENCE_DIGITS - 1;

/** Prefijo de la sucursal; null si su codigo no es una sola letra A-Z. */
export const branchNumberPrefix = (branchCode: string | null | undefined): string | null => {
  const code = (branchCode ?? '').trim().toUpperCase();
  return /^[A-Z]$/.test(code) ? String(code.charCodeAt(0) - 64).padStart(2, '0') : null;
};

/** Numero que sigue al mas alto de la sucursal; null si se agoto el consecutivo. */
export const formatNextNumber = (prefix: string, maxSequence: number): string | null =>
  maxSequence >= MAX_SEQUENCE ? null : `${prefix}${String(maxSequence + 1).padStart(SEQUENCE_DIGITS, '0')}`;

/**
 * Siguiente numero libre de la sucursal. Cuenta tambien los numeros que solo aparecen en checadas sin vincular o
 * ya dados de alta en un reloj, para no entregar el de otra persona. Se ignora el del propio colaborador.
 * No lo reserva: al guardar se valida que siga libre.
 */
export const getNextEmployeeNumber = async (
  employeeId: number,
  branchId: number,
  db: Queryable = pool,
): Promise<string> => {
  const employee = await db.query('SELECT 1 FROM public.employees WHERE id = $1', [employeeId]);
  if (employee.rows.length === 0) return notFound('El colaborador no existe.');

  const branch = await db.query('SELECT code, name FROM public.helpdesk_asset_units WHERE id = $1 AND is_active', [branchId]);
  if (branch.rows.length === 0) return invalid('La sucursal indicada no existe o esta inactiva.');
  const { code, name } = branch.rows[0] as { code: string; name: string };
  const prefix = branchNumberPrefix(code);
  if (!prefix) {
    return invalid(`No se puede generar el numero: el codigo de ${name} (${code}) debe ser una sola letra de la A a la Z.`);
  }

  const { rows } = await db.query(
    `SELECT COALESCE(MAX(RIGHT(used.number, ${SEQUENCE_DIGITS})::int), 0) AS max_sequence
       FROM (
         SELECT device_employee_number AS number FROM attendance.employee_profiles WHERE employee_id <> $2
         UNION ALL
         SELECT synced_number FROM attendance.employee_device_branches WHERE employee_id <> $2
         UNION ALL
         SELECT device_employee_number FROM attendance.punches WHERE employee_id IS DISTINCT FROM $2
       ) used
      WHERE used.number ~ ('^' || $1 || '[0-9]{${SEQUENCE_DIGITS}}$')`,
    [prefix, employeeId],
  );
  const next = formatNextNumber(prefix, Number(rows[0].max_sequence));
  return next ?? conflict(`Se agotaron los numeros de empleado de ${name}.`);
};
