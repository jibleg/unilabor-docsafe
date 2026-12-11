-- =============================================================================
-- Indicadores de desempeno analitico (ANA-REG-053) - Etapa 1: base.
--
-- Schema propio `analytical`. Referencia, sin duplicar, a:
--   public.helpdesk_asset_units -> sucursales (cualquier unidad puede tener analitos)
--   public.helpdesk_assets      -> equipo donde se corre el analito (opcional)
--   public.users                -> quimicos asignados y autores de cambios
--
-- Modelo:
--   areas              Hematologia, Coagulacion, Quimica Clinica, ...
--   spec_sources       fuentes de especificacion (EFLM VB Minima, CLIA 2024, ...)
--   analytes           catalogo general de analitos (administrable)
--   branch_analytes    analito corriendo en una sucursal (y opcionalmente un equipo)
--   branch_analyte_limits    limites permitidos con vigencia desde un mes
--   branch_analyte_analysts  quimicos que capturan ese analito en esa sucursal
--
-- Sin DELETE fisico: bajas logicas (is_active / revoked_at). Los limites no se
-- borran; uno nuevo con vigencia posterior sustituye al anterior.
-- 100 % aditivo e idempotente. Crea el modulo ANALYTICAL, 5 permisos y 4 roles.
-- =============================================================================
BEGIN;

DO $$
DECLARE
  users_id_type TEXT;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod)
    INTO users_id_type
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'users'
    AND a.attname = 'id' AND a.attnum > 0 AND NOT a.attisdropped;

  IF users_id_type IS DISTINCT FROM 'uuid' THEN
    RAISE EXCEPTION 'analytical: se esperaba public.users.id uuid, se encontro %', users_id_type;
  END IF;
  IF to_regclass('public.helpdesk_asset_units') IS NULL OR to_regclass('public.helpdesk_assets') IS NULL THEN
    RAISE EXCEPTION 'analytical: faltan public.helpdesk_asset_units / public.helpdesk_assets';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS analytical;

-- 1. Areas --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS analytical.areas (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  sort_order  SMALLINT NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_analytical_areas_name ON analytical.areas (LOWER(name));

INSERT INTO analytical.areas (name, sort_order)
SELECT src.name, src.sort_order
FROM (VALUES ('Hematología', 10), ('Coagulación', 20), ('Química Clínica', 30), ('Inmunología Especial', 40))
  AS src(name, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM analytical.areas a WHERE LOWER(a.name) = LOWER(src.name));

-- 2. Fuentes de especificacion ------------------------------------------------
CREATE TABLE IF NOT EXISTS analytical.spec_sources (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  sort_order  SMALLINT NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_analytical_spec_sources_name ON analytical.spec_sources (LOWER(name));

INSERT INTO analytical.spec_sources (name, sort_order)
SELECT src.name, src.sort_order
FROM (VALUES
  ('EFLM VB Óptima', 10),
  ('EFLM VB Deseable', 20),
  ('EFLM VB Mínima', 30),
  ('CLIA 2024', 40),
  ('RiliBÄK', 50),
  ('RCPA', 60)
) AS src(name, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM analytical.spec_sources s WHERE LOWER(s.name) = LOWER(src.name));

-- 3. Analitos -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS analytical.analytes (
  id                  BIGSERIAL PRIMARY KEY,
  name                TEXT NOT NULL,
  area_id             BIGINT NOT NULL REFERENCES analytical.areas(id) ON DELETE RESTRICT,
  measurement_unit    TEXT NULL,
  level_count         SMALLINT NOT NULL DEFAULT 2 CHECK (level_count IN (2, 3)),
  notes               TEXT NULL,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_analytical_analytes_name ON analytical.analytes (LOWER(name));

-- 4. Analito por sucursal (y equipo) ----------------------------------------------
CREATE TABLE IF NOT EXISTS analytical.branch_analytes (
  id                  BIGSERIAL PRIMARY KEY,
  analyte_id          BIGINT NOT NULL REFERENCES analytical.analytes(id) ON DELETE RESTRICT,
  branch_id           BIGINT NOT NULL REFERENCES public.helpdesk_asset_units(id) ON DELETE RESTRICT,
  asset_id            BIGINT NULL REFERENCES public.helpdesk_assets(id) ON DELETE SET NULL,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Un analito puede correr en mas de un equipo de la misma sucursal, pero no dos
-- veces en el mismo equipo (o dos veces "sin equipo").
CREATE UNIQUE INDEX IF NOT EXISTS ux_analytical_branch_analytes
  ON analytical.branch_analytes (analyte_id, branch_id, COALESCE(asset_id, 0));
CREATE INDEX IF NOT EXISTS ix_analytical_branch_analytes_branch ON analytical.branch_analytes (branch_id);

-- 5. Limites permitidos con vigencia ------------------------------------------
CREATE TABLE IF NOT EXISTS analytical.branch_analyte_limits (
  id                  BIGSERIAL PRIMARY KEY,
  branch_analyte_id   BIGINT NOT NULL REFERENCES analytical.branch_analytes(id) ON DELETE RESTRICT,
  source_id           BIGINT NOT NULL REFERENCES analytical.spec_sources(id) ON DELETE RESTRICT,
  valid_from          DATE NOT NULL CHECK (EXTRACT(DAY FROM valid_from) = 1),
  allowable_cv        NUMERIC(8,3) NULL CHECK (allowable_cv IS NULL OR allowable_cv > 0),
  allowable_bias      NUMERIC(8,3) NULL CHECK (allowable_bias IS NULL OR allowable_bias > 0),
  allowable_te        NUMERIC(8,3) NOT NULL CHECK (allowable_te > 0),
  notes               TEXT NULL,
  created_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_analytical_limits_month UNIQUE (branch_analyte_id, valid_from)
);

-- 6. Quimicos asignados ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS analytical.branch_analyte_analysts (
  id                  BIGSERIAL PRIMARY KEY,
  branch_analyte_id   BIGINT NOT NULL REFERENCES analytical.branch_analytes(id) ON DELETE RESTRICT,
  user_id             UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  assigned_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  assigned_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  revoked_at          TIMESTAMPTZ NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_analytical_analysts_active
  ON analytical.branch_analyte_analysts (branch_analyte_id, user_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_analytical_analysts_user
  ON analytical.branch_analyte_analysts (user_id) WHERE revoked_at IS NULL;

-- 7. Modulo, permisos y roles ---------------------------------------------------
INSERT INTO public.modules (code, name, description, icon, is_active, sort_order)
SELECT 'ANALYTICAL', 'Desempeño Analítico',
       'Indicadores de desempeño analítico (ANA-REG-053): sigma, sesgo, CV y reglas de control por analito y sucursal.',
       'flask', TRUE, 60
WHERE NOT EXISTS (SELECT 1 FROM public.modules m WHERE UPPER(m.code) = 'ANALYTICAL');

INSERT INTO public.permissions (code, module_id, resource, action, description)
SELECT src.code, m.id, split_part(src.code, '.', 2), split_part(src.code, '.', 3), src.description
FROM (
  VALUES
    ('ANALYTICAL.RECORDS.READ',       'Consultar analitos, sucursales, limites e indicadores de desempeno analitico'),
    ('ANALYTICAL.RESULTS.CAPTURE',    'Capturar CV, media y media del grupo de los analitos asignados'),
    ('ANALYTICAL.RESULTS.REVIEW',     'Revisar el registro mensual de indicadores'),
    ('ANALYTICAL.RESULTS.AUTHORIZE',  'Autorizar y cerrar el registro mensual de indicadores'),
    ('ANALYTICAL.CATALOG.MANAGE',     'Administrar analitos, areas, fuentes, limites, analitos por sucursal y quimicos asignados')
) AS src(code, description)
INNER JOIN public.modules m ON UPPER(m.code) = 'ANALYTICAL'
WHERE NOT EXISTS (SELECT 1 FROM public.permissions p WHERE UPPER(p.code) = UPPER(src.code));

INSERT INTO public.roles (code, name, description, module_id, is_system, is_active)
SELECT src.code, src.name, src.description, m.id, TRUE, TRUE
FROM (
  VALUES
    ('ANALYTICAL_ADMIN',    'Desempeño analítico · Administrador',
     'Control total: catalogo de analitos, limites, quimicos, captura, revision y autorizacion'),
    ('ANALYTICAL_ANALYST',  'Desempeño analítico · Químico',
     'Captura los indicadores de los analitos que tiene asignados'),
    ('ANALYTICAL_REVIEWER', 'Desempeño analítico · Revisor',
     'Consulta y revisa el registro mensual'),
    ('ANALYTICAL_VIEWER',   'Desempeño analítico · Consulta',
     'Solo consulta analitos, limites e indicadores')
) AS src(code, name, description)
INNER JOIN public.modules m ON UPPER(m.code) = 'ANALYTICAL'
WHERE NOT EXISTS (SELECT 1 FROM public.roles r WHERE UPPER(r.code) = UPPER(src.code));

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM (
  VALUES
    ('ANALYTICAL_ADMIN',    'ANALYTICAL.RECORDS.READ'),
    ('ANALYTICAL_ADMIN',    'ANALYTICAL.RESULTS.CAPTURE'),
    ('ANALYTICAL_ADMIN',    'ANALYTICAL.RESULTS.REVIEW'),
    ('ANALYTICAL_ADMIN',    'ANALYTICAL.RESULTS.AUTHORIZE'),
    ('ANALYTICAL_ADMIN',    'ANALYTICAL.CATALOG.MANAGE'),
    ('ANALYTICAL_ANALYST',  'ANALYTICAL.RECORDS.READ'),
    ('ANALYTICAL_ANALYST',  'ANALYTICAL.RESULTS.CAPTURE'),
    ('ANALYTICAL_REVIEWER', 'ANALYTICAL.RECORDS.READ'),
    ('ANALYTICAL_REVIEWER', 'ANALYTICAL.RESULTS.REVIEW'),
    ('ANALYTICAL_VIEWER',   'ANALYTICAL.RECORDS.READ'),
    ('ADMIN_SUPERUSER',     'ANALYTICAL.RECORDS.READ'),
    ('ADMIN_SUPERUSER',     'ANALYTICAL.RESULTS.CAPTURE'),
    ('ADMIN_SUPERUSER',     'ANALYTICAL.RESULTS.REVIEW'),
    ('ADMIN_SUPERUSER',     'ANALYTICAL.RESULTS.AUTHORIZE'),
    ('ADMIN_SUPERUSER',     'ANALYTICAL.CATALOG.MANAGE')
) AS src(role_code, permission_code)
INNER JOIN public.roles r ON UPPER(r.code) = src.role_code
INNER JOIN public.permissions p ON UPPER(p.code) = src.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
