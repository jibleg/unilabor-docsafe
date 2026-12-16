import pool from '../config/db';
import { DB_SESSION_TIMEZONE } from '../config/db-timezone';
import type { AuditActivityQuery } from '../schemas/audit.schema';
import { buildPaginatedResult, resolvePagination, type PaginatedResult } from '../utils/pagination';

/** Movimiento de la bitácora, con el nombre de lo que tocó cuando se puede resolver. */
export interface AuditActivityRecord {
  id: number;
  accessed_at: string;
  action: string;
  module_code: string | null;
  ip_address: string | null;
  user_id: string | null;
  full_name: string | null;
  email: string | null;
  /** Documento, activo o cuenta a la que se refiere el movimiento. */
  subject: string | null;
  /** Colaborador al que se refiere (no quien lo hizo). */
  employee_name: string | null;
}

export interface AuditPerson {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
}

/** Los días se cuentan en hora de México aunque la base trabaje en UTC. */
const TIME_ZONE = DB_SESSION_TIMEZONE;

/** Los registros más antiguos no guardaron el módulo: se reconoce por el inicio de la acción. */
const moduleCondition = (position: number) =>
  `(l.module_code = $${position}::text OR (l.module_code IS NULL AND left(l.action, length($${position}::text) + 1) = $${position}::text || '_'))`;

export const listAuditActivity = async (query: AuditActivityQuery): Promise<PaginatedResult<AuditActivityRecord>> => {
  const { page, limit, offset } = resolvePagination(query, { defaultLimit: 50 });
  const values: unknown[] = [query.from, query.to, TIME_ZONE];
  const where = [
    'l.accessed_at >= ($1::date)::timestamp AT TIME ZONE $3',
    'l.accessed_at < ($2::date + 1)::timestamp AT TIME ZONE $3',
  ];
  if (query.user_id) {
    values.push(query.user_id);
    where.push(`l.user_id = $${values.length}::uuid`);
  }
  if (query.employee_id) {
    values.push(query.employee_id);
    where.push(`l.employee_id = $${values.length}`);
  }
  if (query.module_code) {
    values.push(query.module_code);
    where.push(moduleCondition(values.length));
  }
  const whereSql = where.join(' AND ');

  // Primero se corta la página y después se buscan los nombres, solo de esas filas.
  const [rows, count] = await Promise.all([
    pool.query(
      `
        SELECT l.id, l.accessed_at, l.action, l.module_code, l.ip_address, l.user_id,
               u.full_name, u.email,
               COALESCE(d.title, ed.title, a.asset_code || ' · ' || a.name, target.full_name, l.metadata->>'document') AS subject,
               e.full_name AS employee_name
        FROM (
          SELECT l.* FROM public.access_logs l
          WHERE ${whereSql}
          ORDER BY l.accessed_at DESC, l.id DESC
          LIMIT $${values.length + 1} OFFSET $${values.length + 2}
        ) l
        LEFT JOIN public.users u ON u.id = l.user_id
        LEFT JOIN public.documents d ON d.id = l.document_id
        LEFT JOIN public.employee_documents ed ON l.entity_type = 'employee_document' AND ed.id = l.entity_id
        LEFT JOIN public.helpdesk_assets a ON l.entity_type = 'helpdesk_asset' AND a.id = l.entity_id
        LEFT JOIN public.users target ON left(l.action, 5) = 'USER_' AND target.id::text = split_part(l.action, ':', 2)
        LEFT JOIN public.employees e ON e.id = l.employee_id
        ORDER BY l.accessed_at DESC, l.id DESC;
      `,
      [...values, limit, offset],
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM public.access_logs l WHERE ${whereSql};`, values),
  ]);

  return buildPaginatedResult(rows.rows as AuditActivityRecord[], count.rows[0]?.total, page, limit);
};

/** Personas con algún movimiento, también las que ya no tienen la cuenta activa. */
export const listAuditPeople = async (moduleCode?: AuditActivityQuery['module_code']): Promise<AuditPerson[]> => {
  const result = await pool.query(`
    SELECT u.id, u.full_name, u.email, u.is_active
    FROM public.users u
    WHERE u.id IN (SELECT l.user_id FROM public.access_logs l ${moduleCode ? `WHERE ${moduleCondition(1)}` : ''})
    ORDER BY public.f_unaccent(u.full_name);
  `, moduleCode ? [moduleCode] : []);
  return result.rows;
};
