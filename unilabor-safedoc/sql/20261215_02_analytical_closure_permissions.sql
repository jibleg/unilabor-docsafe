-- =============================================================================
-- Indicadores de desempeno analitico - Permisos de firma del cierre mensual.
--
-- Requiere 20261213_02. Cada firma del ANA-REG-053 tiene su propio permiso, para
-- asignarla a un rol sin darle el resto de la administracion del modulo:
--   ANALYTICAL.CLOSURE.ELABORATE  Elaboro  (antes CATALOG.MANAGE)
--   ANALYTICAL.CLOSURE.REVIEW     Reviso   (antes RESULTS.REVIEW)
--   ANALYTICAL.CLOSURE.APPROVE    Aprobo y reabrir (antes RESULTS.AUTHORIZE)
--
-- Cada rol que hoy puede firmar una casilla recibe el permiso nuevo: nadie gana
-- ni pierde firmas al aplicar. Se asignan solo al crear el permiso, para que
-- volver a correr el script no deshaga lo que despues cambie el administrador.
-- RESULTS.REVIEW queda solo para los seguimientos. RESULTS.AUTHORIZE ya no
-- controla nada: se desactiva (no se borra) y sale de la matriz de roles.
--
-- Va ANTES del backend nuevo. El backend anterior sigue funcionando con ella.
-- =============================================================================
BEGIN;

DO $$
DECLARE
  spec RECORD;
  new_id BIGINT;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      ('ANALYTICAL.CLOSURE.ELABORATE', 'ELABORATE', 'ANALYTICAL.CATALOG.MANAGE',    'Cierre mensual: firmar «Elaboró»'),
      ('ANALYTICAL.CLOSURE.REVIEW',    'REVIEW',    'ANALYTICAL.RESULTS.REVIEW',    'Cierre mensual: firmar «Revisó»'),
      ('ANALYTICAL.CLOSURE.APPROVE',   'APPROVE',   'ANALYTICAL.RESULTS.AUTHORIZE', 'Cierre mensual: firmar «Aprobó» y reabrir el registro')
    ) AS v(code, action, previous_code, description)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.permissions p WHERE UPPER(p.code) = spec.code) THEN
      INSERT INTO public.permissions (code, module_id, resource, action, description)
      SELECT spec.code, m.id, 'CLOSURE', spec.action, spec.description
        FROM public.modules m WHERE UPPER(m.code) = 'ANALYTICAL'
      RETURNING id INTO STRICT new_id;

      INSERT INTO public.role_permissions (role_id, permission_id)
      SELECT rp.role_id, new_id
        FROM public.role_permissions rp
        JOIN public.permissions p ON p.id = rp.permission_id
       WHERE UPPER(p.code) = spec.previous_code
      ON CONFLICT (role_id, permission_id) DO NOTHING;
    END IF;
  END LOOP;
END $$;

UPDATE public.permissions
   SET description = 'Revisar, devolver y cerrar los seguimientos', updated_at = NOW()
 WHERE UPPER(code) = 'ANALYTICAL.RESULTS.REVIEW';

UPDATE public.permissions
   SET is_active = FALSE, updated_at = NOW()
 WHERE UPPER(code) = 'ANALYTICAL.RESULTS.AUTHORIZE' AND is_active;

COMMIT;
