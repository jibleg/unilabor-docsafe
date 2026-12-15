import pool from '../../config/db';

/**
 * Permisos que vienen de un rol PROPIO del modulo Desempeno analitico.
 *
 * Firmar el cierre mensual (y reabrirlo), recibir sus avisos y figurar como
 * quimico exige un rol del modulo: el superusuario del sistema tiene todos los
 * permisos para administrar, pero no por eso elabora, revisa ni aprueba el
 * ANA-REG-053.
 */

/** Revisar, devolver y cerrar seguimientos (las firmas del cierre tienen permisos propios, ver SLOT_SPEC). */
export const FOLLOWUP_REVIEW = 'ANALYTICAL.RESULTS.REVIEW';

export interface Recipient {
  user_id: string;
  full_name: string;
  email: string | null;
}

const MODULE_ROLE_PERMISSIONS = `
       FROM public.users u
       JOIN public.user_roles ur ON ur.user_id = u.id AND ur.is_active
       JOIN public.roles r ON r.id = ur.role_id AND r.is_active
       JOIN public.modules m ON m.id = r.module_id AND UPPER(m.code) = 'ANALYTICAL'
       JOIN public.role_permissions rp ON rp.role_id = r.id
       JOIN public.permissions p ON p.id = rp.permission_id AND p.is_active`;

/** Usuarios activos con un rol activo del modulo que incluya el permiso. */
export const usersWithModulePermission = async (permission: string): Promise<Recipient[]> => {
  const { rows } = await pool.query<Recipient>(
    `SELECT DISTINCT u.id AS user_id, u.full_name, u.email ${MODULE_ROLE_PERMISSIONS}
      WHERE u.is_active AND UPPER(p.code) = $1`,
    [permission],
  );
  return rows;
};

/** Permisos del usuario que le dan sus roles del modulo (sin contar al superusuario). */
export const modulePermissionsOf = async (userId: string): Promise<Set<string>> => {
  const { rows } = await pool.query<{ code: string }>(
    `SELECT DISTINCT UPPER(p.code) AS code ${MODULE_ROLE_PERMISSIONS}
      WHERE u.is_active AND u.id = $1`,
    [userId],
  );
  return new Set(rows.map((row) => row.code));
};
