import type { PoolClient } from 'pg';
import pool from '../../config/db';
import { invalid, notFound } from './analytical-errors';
import { auditAnalytical } from './analytical-shared';
import { getBranchAnalyte, type BranchAnalyteRow } from './branch-analytes.service';

/**
 * Quimicos asignados por analito y sucursal. Solo pueden asignarse usuarios
 * activos con un rol del modulo que incluya el permiso de captura (p. ej.
 * «Desempeño analítico · Químico»). El superusuario del sistema no cuenta: tiene
 * todos los permisos, pero no es quimico. Quitar una asignacion es baja logica.
 */

const CAPTURE_PERMISSION = 'ANALYTICAL.RESULTS.CAPTURE';

export interface AnalystCandidate {
  user_id: string;
  full_name: string;
  email: string;
  assignment_count: number;
}

export const listAnalystCandidates = async (): Promise<AnalystCandidate[]> => {
  const { rows } = await pool.query<AnalystCandidate>(
    `SELECT u.id AS user_id, u.full_name, u.email,
            (SELECT COUNT(*)::int FROM analytical.branch_analyte_analysts aa
              JOIN analytical.branch_analytes ba ON ba.id = aa.branch_analyte_id AND ba.is_active
             WHERE aa.user_id = u.id AND aa.revoked_at IS NULL) AS assignment_count
       FROM public.users u
      WHERE u.is_active
        AND EXISTS (
          SELECT 1 FROM public.user_roles ur
            JOIN public.roles r ON r.id = ur.role_id AND r.is_active
            JOIN public.modules m ON m.id = r.module_id AND UPPER(m.code) = 'ANALYTICAL'
            JOIN public.role_permissions rp ON rp.role_id = r.id
            JOIN public.permissions p ON p.id = rp.permission_id
           WHERE ur.user_id = u.id AND ur.is_active AND UPPER(p.code) = $1)
      ORDER BY u.full_name`,
    [CAPTURE_PERMISSION],
  );
  return rows;
};

const assertCandidates = async (userIds: string[]) => {
  if (!userIds.length) return;
  const candidates = new Set((await listAnalystCandidates()).map((c) => c.user_id));
  const missing = userIds.filter((id) => !candidates.has(id));
  if (missing.length) {
    invalid('Uno o mas usuarios no estan activos o no tienen el permiso de captura de desempeno analitico.');
  }
};

/** Sincroniza las asignaciones activas de un par (analito-sucursal, usuario) dentro de una transaccion. */
const syncPairs = async (
  client: PoolClient,
  pairs: { add: Array<[number, string]>; revoke: Array<[number, string]> },
  actorId: string,
) => {
  for (const [branchAnalyteId, userId] of pairs.revoke) {
    await client.query(
      `UPDATE analytical.branch_analyte_analysts
          SET revoked_at = NOW(), revoked_by_user_id = $3
        WHERE branch_analyte_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [branchAnalyteId, userId, actorId],
    );
  }
  for (const [branchAnalyteId, userId] of pairs.add) {
    await client.query(
      `INSERT INTO analytical.branch_analyte_analysts (branch_analyte_id, user_id, assigned_by_user_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (branch_analyte_id, user_id) WHERE revoked_at IS NULL DO NOTHING`,
      [branchAnalyteId, userId, actorId],
    );
  }
};

const runInTransaction = async (work: (client: PoolClient) => Promise<void>) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await work(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

/** Reemplaza los quimicos de un analito en una sucursal. */
export const setBranchAnalyteAnalysts = async (
  branchAnalyteId: number,
  userIds: string[],
  actorId: string,
): Promise<BranchAnalyteRow> => {
  const current = await getBranchAnalyte(branchAnalyteId);
  const wanted = [...new Set(userIds)];
  await assertCandidates(wanted);
  const existing = new Set(current.analysts.map((a) => a.user_id));
  const add = wanted.filter((id) => !existing.has(id)).map((id): [number, string] => [branchAnalyteId, id]);
  const revoke = [...existing].filter((id) => !wanted.includes(id)).map((id): [number, string] => [branchAnalyteId, id]);
  if (add.length || revoke.length) {
    await runInTransaction((client) => syncPairs(client, { add, revoke }, actorId));
    await auditAnalytical(actorId, 'analytical_analysts_updated', 'analytical_branch_analyte', branchAnalyteId, {
      added: add.map(([, id]) => id),
      revoked: revoke.map(([, id]) => id),
    });
  }
  return getBranchAnalyte(branchAnalyteId);
};

/** Analitos-sucursal asignados a un quimico (activos). */
export const listAnalystAssignments = async (userId: string): Promise<number[]> => {
  const { rows } = await pool.query<{ id: number }>(
    `SELECT aa.branch_analyte_id::int AS id
       FROM analytical.branch_analyte_analysts aa
       JOIN analytical.branch_analytes ba ON ba.id = aa.branch_analyte_id AND ba.is_active
      WHERE aa.user_id = $1 AND aa.revoked_at IS NULL`,
    [userId],
  );
  return rows.map((row) => row.id);
};

/** Reemplaza los analitos-sucursal de un quimico. */
export const setAnalystAssignments = async (
  userId: string,
  branchAnalyteIds: number[],
  actorId: string,
): Promise<number[]> => {
  const wanted = [...new Set(branchAnalyteIds)];
  const { rows: user } = await pool.query('SELECT 1 FROM public.users WHERE id = $1', [userId]);
  if (!user.length) notFound('Usuario no encontrado.');
  if (wanted.length) await assertCandidates([userId]);
  if (wanted.length) {
    const { rows } = await pool.query<{ id: number }>(
      'SELECT id::int AS id FROM analytical.branch_analytes WHERE id = ANY($1::bigint[]) AND is_active',
      [wanted],
    );
    if (rows.length !== wanted.length) invalid('Uno o mas analitos no estan asignados a la sucursal o estan inactivos.');
  }
  const existing = await listAnalystAssignments(userId);
  const add = wanted.filter((id) => !existing.includes(id)).map((id): [number, string] => [id, userId]);
  const revoke = existing.filter((id) => !wanted.includes(id)).map((id): [number, string] => [id, userId]);
  if (add.length || revoke.length) {
    await runInTransaction((client) => syncPairs(client, { add, revoke }, actorId));
    for (const [id] of add) {
      await auditAnalytical(actorId, 'analytical_analyst_assigned', 'analytical_branch_analyte', id, { user_id: userId });
    }
    for (const [id] of revoke) {
      await auditAnalytical(actorId, 'analytical_analyst_revoked', 'analytical_branch_analyte', id, { user_id: userId });
    }
  }
  return listAnalystAssignments(userId);
};
