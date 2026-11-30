import pool from '../../../config/db';
import { conflict, invalid, notFound } from '../attendance-errors';
import { normalizePositionKey } from '../engine/vacation-rules';

/** Privilegio individual de anticipacion corta y cupo de ausencias por puesto y sucursal. */

export interface PrivilegeView {
  id: number;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  reason: string;
  valid_until: string | null;
  granted_by_name: string | null;
  granted_at: string;
}

export const listPrivileges = async (): Promise<PrivilegeView[]> => {
  const { rows } = await pool.query<{
    id: string; employee_id: string; full_name: string; employee_code: string; reason: string; valid_until: string | null;
    granted_by_name: string | null; granted_at: Date;
  }>(
    `SELECT p.id::text, p.employee_id::text, e.full_name, e.employee_code, p.reason, p.valid_until::text, u.full_name AS granted_by_name, p.granted_at
       FROM attendance.vacation_privileges p
       JOIN public.employees e ON e.id = p.employee_id
       LEFT JOIN public.users u ON u.id = p.granted_by_user_id
      WHERE p.revoked_at IS NULL
      ORDER BY e.full_name`,
  );
  return rows.map((row) => ({
    id: Number(row.id),
    employee_id: Number(row.employee_id),
    employee_name: row.full_name,
    employee_code: row.employee_code,
    reason: row.reason,
    valid_until: row.valid_until,
    granted_by_name: row.granted_by_name,
    granted_at: row.granted_at.toISOString(),
  }));
};

export const grantPrivilege = async (employeeId: number, reason: string, validUntil: string | null, userId: string): Promise<number> => {
  const text = reason.trim();
  if (text.length < 5) invalid('Escribe el motivo del privilegio (minimo 5 caracteres).');
  const exists = await pool.query('SELECT 1 FROM public.employees WHERE id = $1 AND is_active', [employeeId]);
  if (exists.rows.length === 0) notFound('Colaborador no encontrado o dado de baja.');
  const active = await pool.query('SELECT 1 FROM attendance.vacation_privileges WHERE employee_id = $1 AND revoked_at IS NULL', [employeeId]);
  if (active.rows.length) conflict('El colaborador ya tiene el privilegio vigente.');
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO attendance.vacation_privileges (employee_id, reason, valid_until, granted_by_user_id)
     VALUES ($1, $2, $3::date, $4) RETURNING id::text`,
    [employeeId, text, validUntil, userId],
  );
  return Number(rows[0]?.id);
};

export const revokePrivilege = async (id: number, reason: string, userId: string): Promise<{ employee_id: number }> => {
  const text = reason.trim();
  if (text.length < 5) invalid('Escribe el motivo del retiro (minimo 5 caracteres).');
  const { rows } = await pool.query<{ employee_id: string }>(
    `UPDATE attendance.vacation_privileges SET revoked_at = NOW(), revoked_by_user_id = $2, revoke_reason = $3
      WHERE id = $1 AND revoked_at IS NULL RETURNING employee_id::text`,
    [id, userId, text],
  );
  if (!rows[0]) return notFound('Privilegio no encontrado o ya retirado.');
  return { employee_id: Number(rows[0].employee_id) };
};

export interface PositionQuotaView {
  id: number;
  position_key: string;
  branch_id: number | null;
  branch_name: string | null;
  max_simultaneous: number;
  updated_at: string;
}

export const listPositionQuotas = async (): Promise<PositionQuotaView[]> => {
  const { rows } = await pool.query<{
    id: string; position_key: string; branch_id: string | null; branch_name: string | null; max_simultaneous: number; updated_at: Date;
  }>(
    `SELECT q.id::text, q.position_key, q.branch_id::text, u.name AS branch_name, q.max_simultaneous, q.updated_at
       FROM attendance.vacation_position_quotas q LEFT JOIN public.helpdesk_asset_units u ON u.id = q.branch_id
      ORDER BY q.position_key, u.name NULLS FIRST`,
  );
  return rows.map((row) => ({
    id: Number(row.id),
    position_key: row.position_key,
    branch_id: row.branch_id === null ? null : Number(row.branch_id),
    branch_name: row.branch_name,
    max_simultaneous: row.max_simultaneous,
    updated_at: row.updated_at.toISOString(),
  }));
};

/** Alta o cambio del cupo de un puesto (en una sucursal o en todas). */
export const upsertPositionQuota = async (positionKey: string, branchId: number | null, max: number, userId: string): Promise<void> => {
  const key = normalizePositionKey(positionKey);
  if (!key) invalid('Elige el puesto.');
  if (!Number.isInteger(max) || max < 1 || max > 50) invalid('El cupo debe ser un entero entre 1 y 50.');
  const updated = await pool.query(
    `UPDATE attendance.vacation_position_quotas SET max_simultaneous = $3, updated_by_user_id = $4, updated_at = NOW()
      WHERE position_key = $1 AND branch_id IS NOT DISTINCT FROM $2`,
    [key, branchId, max, userId],
  );
  if (!updated.rowCount) {
    await pool.query(
      `INSERT INTO attendance.vacation_position_quotas (position_key, branch_id, max_simultaneous, updated_by_user_id)
       VALUES ($1, $2, $3, $4)`,
      [key, branchId, max, userId],
    );
  }
};
