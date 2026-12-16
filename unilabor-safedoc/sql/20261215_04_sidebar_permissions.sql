-- =============================================================================
-- Calidad y Desempeno analitico - Un permiso por cada opcion del sidebar.
--
-- Requiere 20261215_02 y _03. Varias opciones compartian permiso; ahora cada una
-- tiene el suyo y se prende o apaga por separado desde Roles:
--   QUALITY.DASHBOARD.READ           Principal           (antes DOCUMENTS.READ)
--   QUALITY.INDICATORS.CAPTURE_READ  Captura             (antes CAPTURE, MANAGE o UNLOCK)
--   QUALITY.INDICATORS.COMPARE       Comparativo         (antes INDICATORS.READ)
--   ANALYTICAL.DASHBOARD.READ        Tablero anual       (antes RECORDS.READ)
--   ANALYTICAL.FOLLOWUPS.READ        Seguimiento         (antes RECORDS.READ)
--   ANALYTICAL.CLOSURE.READ          Cierre mensual      (antes RECORDS.READ)
--   ANALYTICAL.BRANCHES.READ         Por sucursal        (antes RECORDS.READ)
--   ANALYTICAL.ANALYTES.READ         Analitos            (antes RECORDS.READ)
--   ANALYTICAL.ANALYSTS.MANAGE       Quimicos            (antes CATALOG.MANAGE)
--   ANALYTICAL.CAPTURE.READ          Periodo de captura  (antes CATALOG.MANAGE o CAPTURE.UNLOCK)
-- Las demas conservan el que tenian (RECORDS.READ queda solo para Resultados):
-- se aclara su descripcion con el nombre de la opcion que abren. Mi perfil no
-- lleva permiso: es de todos.
--
-- Cada rol que hoy ve una opcion recibe su permiso nuevo: nadie gana ni pierde
-- pantallas al aplicar. Se asignan solo al crear el permiso, para que volver a
-- correr el script no deshaga lo que despues cambie el administrador.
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
      ('QUALITY', 'DASHBOARD', 'READ', ARRAY['QUALITY.DOCUMENTS.READ'],
       'Ver «Principal»: resumen del módulo'),
      ('QUALITY', 'INDICATORS', 'CAPTURE_READ', ARRAY['QUALITY.INDICATORS.CAPTURE', 'QUALITY.INDICATORS.MANAGE', 'QUALITY.INDICATORS.UNLOCK'],
       'Ver «Captura»: consultar la hoja de captura, sin modificarla'),
      ('QUALITY', 'INDICATORS', 'COMPARE', ARRAY['QUALITY.INDICATORS.READ'],
       'Ver «Comparativo»: indicadores entre unidades'),
      ('ANALYTICAL', 'DASHBOARD', 'READ', ARRAY['ANALYTICAL.RECORDS.READ'],
       'Ver «Tablero anual» y exportarlo a Excel'),
      ('ANALYTICAL', 'FOLLOWUPS', 'READ', ARRAY['ANALYTICAL.RECORDS.READ'],
       'Ver «Seguimiento»: lista de seguimientos de alertas'),
      ('ANALYTICAL', 'CLOSURE', 'READ', ARRAY['ANALYTICAL.RECORDS.READ'],
       'Ver «Cierre mensual» y el PDF del registro'),
      ('ANALYTICAL', 'BRANCHES', 'READ', ARRAY['ANALYTICAL.RECORDS.READ'],
       'Ver «Por sucursal»: analitos y límites de cada sucursal'),
      ('ANALYTICAL', 'ANALYTES', 'READ', ARRAY['ANALYTICAL.RECORDS.READ'],
       'Ver «Analitos»: catálogo, áreas, fuentes y reglas de control'),
      ('ANALYTICAL', 'ANALYSTS', 'MANAGE', ARRAY['ANALYTICAL.CATALOG.MANAGE'],
       'Ver «Químicos» y asignarles analitos'),
      ('ANALYTICAL', 'CAPTURE', 'READ', ARRAY['ANALYTICAL.CATALOG.MANAGE', 'ANALYTICAL.CAPTURE.UNLOCK'],
       'Ver «Periodo de captura», sin modificarlo')
    ) AS v(module_code, resource, action, previous_codes, description)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.permissions p
       WHERE UPPER(p.code) = spec.module_code || '.' || spec.resource || '.' || spec.action
    ) THEN
      INSERT INTO public.permissions (code, module_id, resource, action, description)
      SELECT spec.module_code || '.' || spec.resource || '.' || spec.action, m.id, spec.resource, spec.action, spec.description
        FROM public.modules m WHERE UPPER(m.code) = spec.module_code
      RETURNING id INTO STRICT new_id;

      INSERT INTO public.role_permissions (role_id, permission_id)
      SELECT DISTINCT rp.role_id, new_id
        FROM public.role_permissions rp
        JOIN public.permissions p ON p.id = rp.permission_id
       WHERE UPPER(p.code) = ANY (spec.previous_codes)
      ON CONFLICT (role_id, permission_id) DO NOTHING;
    END IF;
  END LOOP;
END $$;

UPDATE public.permissions p
   SET description = v.description, updated_at = NOW()
  FROM (VALUES
    ('QUALITY.DOCUMENTS.READ',     'Ver «Documentos»: consultar, buscar y abrir documentos de calidad'),
    ('QUALITY.READING.MANAGE',     'Ver «Sala de lectura»: publicar documentos a lectura, asignar lectores y dar seguimiento'),
    ('QUALITY.CATEGORIES.WRITE',   'Ver «Categorías»: crear, editar y eliminar categorías documentales'),
    ('QUALITY.SELF.READING',       'Ver «Mis lecturas»: leer y firmar los documentos del SGC que me asignaron'),
    ('QUALITY.INDICATORS.READ',    'Ver «Tablero»: indicadores de una unidad y sus fichas en PDF'),
    ('QUALITY.INDICATORS.MANAGE',  'Ver «Configuración»: indicadores, metas, plazos y responsables; también captura cualquiera'),
    ('QUALITY.INDICATORS.CAPTURE', 'Capturar los indicadores de los que es responsable (además de ver «Captura»)'),
    ('QUALITY.INDICATORS.UNLOCK',  'Autorizar la captura fuera de plazo (además de ver «Captura»)'),
    ('ANALYTICAL.RECORDS.READ',    'Ver «Resultados»: resultados del mes por sucursal'),
    ('ANALYTICAL.RESULTS.CAPTURE', 'Ver «Captura»: capturar CV, media y media del grupo de los analitos asignados'),
    ('ANALYTICAL.CATALOG.MANAGE',  'Modificar analitos, áreas, fuentes, límites, reglas, analitos por sucursal y periodo de captura'),
    ('ANALYTICAL.CAPTURE.UNLOCK',  'Abrir la captura fuera de su periodo (además de ver «Periodo de captura»)')
  ) AS v(code, description)
 WHERE UPPER(p.code) = v.code AND p.description IS DISTINCT FROM v.description;

COMMIT;
