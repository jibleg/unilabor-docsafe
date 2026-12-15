-- =============================================================================
-- Indicadores del SGC (SGC-REG-023) - Etapa 1: configuracion y captura.
--
-- Schema propio `quality_indicators`. Referencia, sin duplicar, a:
--   public.helpdesk_asset_units -> unidades (sucursales)
--   public.users                -> responsables y autores de cambios
--
-- Modelo:
--   indicators        catalogo con todas las propiedades de la ficha
--   targets           meta con vigencia desde un mes: cambiarla no altera lo anterior
--   reconciliations   pares que deben cuadrar (quejas del trimestre vs. sus meses)
--   branch_indicators indicador que se mide en una unidad, con su plazo de captura
--   responsibles      coordinadores que capturan ese indicador en esa unidad
--   results           numerador y denominador de cada periodo
--   result_changes    evidencia: la captura original y cada cambio posterior
--   capture_unlocks   autorizacion para capturar fuera de plazo
--
-- Sin DELETE fisico. Compatible con PostgreSQL 10 (EXECUTE PROCEDURE).
-- 100 % aditivo e idempotente. Crea 4 permisos de Calidad y 1 rol. No carga resultados.
-- Va ANTES del backend nuevo; el backend anterior sigue funcionando con ella.
-- =============================================================================
BEGIN;

CREATE SCHEMA IF NOT EXISTS quality_indicators;

CREATE TABLE IF NOT EXISTS quality_indicators.indicators (
  id                   BIGSERIAL PRIMARY KEY,
  number               SMALLINT NOT NULL UNIQUE CHECK (number > 0),
  name                 TEXT NOT NULL,
  process              TEXT NOT NULL,
  objective            TEXT NOT NULL,
  formula              TEXT NOT NULL,
  direction            VARCHAR(10) NOT NULL CHECK (direction IN ('HIGHER', 'LOWER')),
  frequency            VARCHAR(10) NOT NULL CHECK (frequency IN ('MONTHLY', 'QUARTERLY', 'ANNUAL')),
  -- PERCENT = numerador / denominador x 100; AVERAGE = numerador / denominador; COUNT = solo numerador.
  kind                 VARCHAR(10) NOT NULL CHECK (kind IN ('PERCENT', 'AVERAGE', 'COUNT')),
  unit                 TEXT NOT NULL DEFAULT '',
  responsible_label    TEXT NOT NULL,
  data_source          TEXT NOT NULL,
  capture_notes        TEXT NOT NULL DEFAULT '',
  numerator_label      TEXT NOT NULL,
  denominator_label    TEXT NULL,
  default_denominator  NUMERIC(12,2) NULL CHECK (default_denominator > 0),
  -- Cumplimiento minimo de la meta (%) para quedar en amarillo; menos es rojo.
  yellow_from          NUMERIC(5,2) NOT NULL DEFAULT 90 CHECK (yellow_from > 0 AND yellow_from <= 100),
  -- Permite registrar el avance antes de que termine el periodo.
  allow_progress       BOOLEAN NOT NULL DEFAULT FALSE,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  CONSTRAINT ck_quality_indicator_denominator CHECK ((kind = 'COUNT') = (denominator_label IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_quality_indicators_name ON quality_indicators.indicators (LOWER(name));

CREATE TABLE IF NOT EXISTS quality_indicators.targets (
  id                  BIGSERIAL PRIMARY KEY,
  indicator_id        BIGINT NOT NULL REFERENCES quality_indicators.indicators(id) ON DELETE RESTRICT,
  -- En la unidad del indicador: 95 (%), 10 (dias), 3 (proyectos).
  target              NUMERIC(12,2) NOT NULL CHECK (target >= 0),
  valid_from          DATE NOT NULL CHECK (EXTRACT(DAY FROM valid_from) = 1),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  UNIQUE (indicator_id, valid_from)
);

CREATE TABLE IF NOT EXISTS quality_indicators.reconciliations (
  -- El numerador del trimestre debe ser la suma de los denominadores de sus meses.
  quarterly_indicator_id  BIGINT NOT NULL REFERENCES quality_indicators.indicators(id) ON DELETE RESTRICT,
  monthly_indicator_id    BIGINT NOT NULL REFERENCES quality_indicators.indicators(id) ON DELETE RESTRICT,
  subject                 TEXT NOT NULL,
  PRIMARY KEY (quarterly_indicator_id, monthly_indicator_id)
);

CREATE TABLE IF NOT EXISTS quality_indicators.branch_indicators (
  id                  BIGSERIAL PRIMARY KEY,
  branch_id           BIGINT NOT NULL REFERENCES public.helpdesk_asset_units(id) ON DELETE RESTRICT,
  indicator_id        BIGINT NOT NULL REFERENCES quality_indicators.indicators(id) ON DELETE RESTRICT,
  -- Dias naturales despues del fin del periodo; NULL = sin limite.
  due_days            SMALLINT NULL CHECK (due_days BETWEEN 1 AND 365),
  start_month         DATE NOT NULL CHECK (EXTRACT(DAY FROM start_month) = 1),
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  UNIQUE (branch_id, indicator_id)
);

CREATE TABLE IF NOT EXISTS quality_indicators.responsibles (
  id                   BIGSERIAL PRIMARY KEY,
  branch_indicator_id  BIGINT NOT NULL REFERENCES quality_indicators.branch_indicators(id) ON DELETE RESTRICT,
  user_id              UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  assigned_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assigned_by_user_id  UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  revoked_at           TIMESTAMPTZ NULL,
  revoked_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  CONSTRAINT ck_quality_indicator_responsible_revoked CHECK ((revoked_at IS NULL) = (revoked_by_user_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_quality_indicator_responsibles_active
  ON quality_indicators.responsibles (branch_indicator_id, user_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_quality_indicator_responsibles_user
  ON quality_indicators.responsibles (user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS quality_indicators.results (
  id                   BIGSERIAL PRIMARY KEY,
  branch_indicator_id  BIGINT NOT NULL REFERENCES quality_indicators.branch_indicators(id) ON DELETE RESTRICT,
  -- Primer dia del mes, trimestre o anio.
  period_start         DATE NOT NULL CHECK (EXTRACT(DAY FROM period_start) = 1),
  numerator            NUMERIC(14,2) NOT NULL CHECK (numerator >= 0),
  denominator          NUMERIC(14,2) NULL CHECK (denominator >= 0),
  notes                TEXT NULL,
  -- Sube con cada cambio: impide que dos personas se pisen la captura.
  version              INTEGER NOT NULL DEFAULT 1,
  captured_by_user_id  UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  captured_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by_user_id   UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (branch_indicator_id, period_start)
);

CREATE TABLE IF NOT EXISTS quality_indicators.capture_unlocks (
  id                   BIGSERIAL PRIMARY KEY,
  branch_indicator_id  BIGINT NOT NULL REFERENCES quality_indicators.branch_indicators(id) ON DELETE RESTRICT,
  period_start         DATE NOT NULL CHECK (EXTRACT(DAY FROM period_start) = 1),
  reason               TEXT NOT NULL CHECK (char_length(btrim(reason)) >= 10),
  opened_by_user_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  opened_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closes_at            TIMESTAMPTZ NOT NULL,
  ended_at             TIMESTAMPTZ NULL,
  ended_by_user_id     UUID NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  CONSTRAINT ck_quality_indicator_unlock_dates CHECK (closes_at > opened_at),
  CONSTRAINT ck_quality_indicator_unlock_end CHECK ((ended_at IS NULL) = (ended_by_user_id IS NULL))
);
CREATE INDEX IF NOT EXISTS ix_quality_indicator_unlocks_period
  ON quality_indicators.capture_unlocks (branch_indicator_id, period_start);

CREATE TABLE IF NOT EXISTS quality_indicators.result_changes (
  id                   BIGSERIAL PRIMARY KEY,
  result_id            BIGINT NOT NULL REFERENCES quality_indicators.results(id) ON DELETE RESTRICT,
  version              INTEGER NOT NULL,
  numerator            NUMERIC(14,2) NOT NULL,
  denominator          NUMERIC(14,2) NULL,
  notes                TEXT NULL,
  reason               TEXT NULL,
  -- Autorizacion usada, si se capturo fuera de plazo.
  unlock_id            BIGINT NULL REFERENCES quality_indicators.capture_unlocks(id) ON DELETE RESTRICT,
  changed_by_user_id   UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  changed_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (result_id, version)
);

CREATE OR REPLACE FUNCTION quality_indicators.forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'quality_indicators: % es evidencia y no se puede borrar', TG_TABLE_NAME;
END $$;
CREATE OR REPLACE FUNCTION quality_indicators.forbid_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'quality_indicators: % es evidencia y no se modifica', TG_TABLE_NAME;
END $$;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['indicators', 'targets', 'branch_indicators', 'responsibles', 'results', 'capture_unlocks', 'result_changes']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_no_delete ON quality_indicators.%I', table_name);
    EXECUTE format('CREATE TRIGGER trg_no_delete BEFORE DELETE ON quality_indicators.%I FOR EACH ROW EXECUTE PROCEDURE quality_indicators.forbid_delete()', table_name);
  END LOOP;
END $$;
DROP TRIGGER IF EXISTS trg_no_update ON quality_indicators.result_changes;
CREATE TRIGGER trg_no_update BEFORE UPDATE ON quality_indicators.result_changes
  FOR EACH ROW EXECUTE PROCEDURE quality_indicators.forbid_update();

-- Catalogo inicial: las 14 fichas del SGC-REG-023. Solo si esta vacio, para no deshacer ediciones.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM quality_indicators.indicators) THEN RETURN; END IF;

  CREATE TEMP TABLE seed_indicators ON COMMIT DROP AS
  SELECT * FROM (VALUES
  (1, 'Índice global de satisfacción del cliente', 'Global', 'Nivel de satisfacción de nuestros clientes', '(Encuestas satisfactorias / Total de encuestas aplicadas) x 100', 'HIGHER', 'MONTHLY', 'PERCENT', '%', 'Coordinaciones preanalítica, analítica y postanalítica', 'Encuestas de satisfacción digitales y escritas (pregunta 1), aplicadas por la Coordinación de Comercialización, Mercadotecnia y Relaciones Públicas', 'Se considera la calificación de la pregunta 1 de las encuestas digitales y escritas; las aplica la Coordinación de Comercialización, Mercadotecnia y Relaciones Públicas.', 'Encuestas satisfactorias', 'Total de encuestas aplicadas', NULL, FALSE, 95),
  (2, '% de errores de identificación', 'Preexamen', 'Reducir errores en datos del paciente', '(Pacientes con error / Total de pacientes en el mes) x 100', 'LOWER', 'MONTHLY', 'PERCENT', '%', 'Coordinador de Procedimientos Preanalíticos', 'Registro de errores (formulario digital) y modificaciones del expediente del paciente en X-LAB', 'Modificaciones del expediente del paciente después del cobro. Datos considerados: nombre completo, fecha de nacimiento, género, pruebas, correo electrónico y número de celular.', 'Pacientes con error', 'Total de pacientes del mes', NULL, FALSE, 3),
  (3, 'Nivel de satisfacción en toma de muestra', 'Preexamen', 'Mejorar satisfacción en toma de muestra', '(Encuestas satisfactorias en las preguntas de toma de muestra / Total de encuestas aplicadas) x 100', 'HIGHER', 'MONTHLY', 'PERCENT', '%', 'Coordinador de Procedimientos Preanalíticos', 'Encuestas de satisfacción (pregunta 4, atención brindada en la toma de muestra)', 'Pregunta 4 de la encuesta: atención brindada en la toma de muestra.', 'Encuestas satisfactorias en las preguntas de toma de muestra', 'Total de encuestas aplicadas', NULL, FALSE, 90),
  (4, '% de pacientes con dobles piquetes', 'Preexamen', 'Disminuir la incidencia de dobles piquetes', '(Pacientes con doble piquete / Total de pacientes con muestra sanguínea del mes) x 100', 'LOWER', 'MONTHLY', 'PERCENT', '%', 'Coordinador de Procedimientos Preanalíticos', 'Herramienta de productividad de flebotomistas en X-LAB', 'Los datos se exportan de la herramienta de productividad de flebotomistas de X-LAB.', 'Pacientes con doble piquete', 'Total de pacientes con muestra sanguínea del mes', NULL, FALSE, 3),
  (5, '% de metodologías que no superan los errores totales permitidos', 'Examen', 'Asegurar la confiabilidad analítica', '(Metodologías con índice de error total menor o igual a 1 / Total de metodologías evaluadas) x 100', 'HIGHER', 'MONTHLY', 'PERCENT', '%', 'Coordinador de Procedimientos Analíticos', 'Registro de indicadores de desempeño analítico ANA-REG-053 (índice de error total por metodología)', 'El índice de cada metodología es su error total entre el error total permitido; el detalle vive en el Registro de indicadores de desempeño analítico ANA-REG-053.', 'Metodologías con índice de error total menor o igual a 1', 'Total de metodologías evaluadas', NULL, FALSE, 90),
  (6, '% de resultados satisfactorios en la EEC', 'Examen', 'Mantener el desempeño en la evaluación externa de la calidad', '(Resultados satisfactorios de la EEC / Total de pruebas inscritas en la EEC) x 100', 'HIGHER', 'MONTHLY', 'PERCENT', '%', 'Coordinador de Procedimientos Analíticos', 'Resultados de los ciclos de los programas de evaluación externa PACAL y QUALITAT', 'Resultados de los ciclos de los programas PACAL y QUALITAT.', 'Resultados satisfactorios de la EEC', 'Total de pruebas inscritas en la EEC', 58, FALSE, 90),
  (7, '% de resultados entregados en tiempo', 'Postexamen', 'Cumplir los tiempos de entrega (TAT)', '(Resultados en tiempo / Total de resultados) x 100', 'HIGHER', 'MONTHLY', 'PERCENT', '%', 'Coordinador de Procedimientos Analíticos', 'X-LAB: hora prometida contra hora de entrega o envío del resultado', 'X-LAB: hora prometida contra hora de entrega o envío del resultado.', 'Resultados entregados en tiempo', 'Total de resultados', NULL, FALSE, 95),
  (8, '% de reportes corregidos', 'Postexamen', 'Disminuir los informes corregidos', '(Reportes corregidos / Total de reportes) x 100', 'LOWER', 'MONTHLY', 'PERCENT', '%', 'Coordinador de Procedimientos Analíticos', 'X-LAB: resultados corregidos después de haber sido validados y entregados', 'X-LAB: resultados corregidos después de haber sido validados y entregados.', 'Reportes corregidos', 'Total de reportes', NULL, FALSE, 1),
  (9, '% de acciones cerradas en tiempo', 'Procesos de apoyo', 'Cerrar las acciones correctivas en el tiempo establecido', '(Acciones cerradas en plazo / Total de acciones) x 100', 'HIGHER', 'QUARTERLY', 'PERCENT', '%', 'Coordinador del Sistema de Gestión de Calidad', 'Seguimiento a quejas, no conformidades y cierre de acciones correctivas SGC-REG-024', 'Del Seguimiento a quejas, no conformidades y cierre de acciones correctivas SGC-REG-024.', 'Acciones cerradas en plazo', 'Total de acciones', NULL, FALSE, 95),
  (10, '% de quejas formales', 'Procesos de apoyo', 'Disminuir las quejas formales', '(Número de quejas / Total de pacientes) x 100', 'LOWER', 'QUARTERLY', 'PERCENT', '%', 'Coordinador del Sistema de Gestión de Calidad', 'Seguimiento a quejas, no conformidades y cierre de acciones correctivas SGC-REG-024', 'Del Seguimiento a quejas, no conformidades y cierre de acciones correctivas SGC-REG-024.', 'Número de quejas', 'Total de pacientes', NULL, FALSE, 1),
  (11, 'Tiempo promedio de respuesta a quejas', 'Procesos de apoyo', 'Atender las quejas con oportunidad', 'Suma de días de atención / Total de quejas', 'LOWER', 'MONTHLY', 'AVERAGE', 'días', 'Coordinador del Sistema de Gestión de Calidad', 'Seguimiento a quejas, no conformidades y cierre de acciones correctivas SGC-REG-024', 'Días de atención de cada queja según el Seguimiento a quejas, no conformidades y cierre de acciones correctivas SGC-REG-024.', 'Suma de días de atención', 'Total de quejas', NULL, FALSE, 10),
  (12, '% de cumplimiento del plan anual de capacitación', 'Procesos de apoyo', 'Cumplir el programa de capacitación', '(Capacitaciones realizadas / Capacitaciones programadas) x 100', 'HIGHER', 'ANNUAL', 'PERCENT', '%', 'Coordinador de Recursos Humanos', 'Programa de capacitación anual REH-REG-015', 'Del Programa de capacitación anual REH-REG-015.', 'Capacitaciones realizadas', 'Capacitaciones programadas', NULL, TRUE, 90),
  (13, '% de pacientes que refieran haber sido discriminados', 'Procesos de apoyo', 'Cero tolerancia a la discriminación', '(Pacientes que refieran discriminación / Total de pacientes) x 100', 'LOWER', 'MONTHLY', 'PERCENT', '%', 'Coordinador de Recursos Humanos', 'Quejas documentadas en el Seguimiento a quejas, no conformidades y cierre de acciones correctivas SGC-REG-024', 'De las quejas documentadas en el Seguimiento a quejas, no conformidades y cierre de acciones correctivas SGC-REG-024.', 'Pacientes que refieran discriminación', 'Total de pacientes', NULL, FALSE, 0),
  (14, 'Número de proyectos de mejora implementados', 'Mejora continua', 'Implementar al menos 3 proyectos de mejora por año enfocados en los riesgos identificados', 'Conteo de proyectos de mejora concluidos en el año', 'HIGHER', 'ANNUAL', 'COUNT', '', 'Comité de Mejora Continua', 'Registro de oportunidades de mejora SGC-REG-025, hoja PROYECTOS', 'Del Registro de oportunidades de mejora SGC-REG-025, hoja PROYECTOS; aquí sólo se asienta el total anual.', 'Proyectos de mejora concluidos en el año', NULL, NULL, TRUE, 3)
  ) AS v(number, name, process, objective, formula, direction, frequency, kind, unit, responsible_label,
         data_source, capture_notes, numerator_label, denominator_label, default_denominator, allow_progress, target);

  INSERT INTO quality_indicators.indicators
    (number, name, process, objective, formula, direction, frequency, kind, unit, responsible_label,
     data_source, capture_notes, numerator_label, denominator_label, default_denominator, allow_progress)
  SELECT number, name, process, objective, formula, direction, frequency, kind, unit, responsible_label,
         data_source, capture_notes, numerator_label, denominator_label, default_denominator::numeric, allow_progress
    FROM seed_indicators ORDER BY number;

  INSERT INTO quality_indicators.targets (indicator_id, target, valid_from)
  SELECT i.id, s.target, DATE '2026-01-01'
    FROM seed_indicators s JOIN quality_indicators.indicators i ON i.number = s.number;

  INSERT INTO quality_indicators.reconciliations (quarterly_indicator_id, monthly_indicator_id, subject)
  SELECT q.id, m.id, 'quejas'
    FROM quality_indicators.indicators q, quality_indicators.indicators m WHERE q.number = 10 AND m.number = 11;

  -- Se inicia con Centro (A) y CIDE (B), sin limite de dias hasta que se configure.
  INSERT INTO quality_indicators.branch_indicators (branch_id, indicator_id, start_month)
  SELECT u.id, i.id, DATE '2026-01-01'
    FROM public.helpdesk_asset_units u, quality_indicators.indicators i WHERE u.code IN ('A', 'B');
END $$;

INSERT INTO public.permissions (code, module_id, resource, action, description)
SELECT v.code, m.id, 'INDICATORS', v.action, v.description
  FROM (VALUES
    ('QUALITY.INDICATORS.READ',    'READ',    'Consultar los indicadores del SGC'),
    ('QUALITY.INDICATORS.CAPTURE', 'CAPTURE', 'Capturar los indicadores de los que es responsable'),
    ('QUALITY.INDICATORS.MANAGE',  'MANAGE',  'Configurar indicadores, metas, plazos y responsables, y capturar cualquiera'),
    ('QUALITY.INDICATORS.UNLOCK',  'UNLOCK',  'Autorizar la captura de un indicador fuera de plazo')
  ) AS v(code, action, description)
  JOIN public.modules m ON UPPER(m.code) = 'QUALITY'
 WHERE NOT EXISTS (SELECT 1 FROM public.permissions p WHERE UPPER(p.code) = v.code);

INSERT INTO public.roles (code, name, description, module_id, is_system, is_active)
SELECT 'QUALITY_INDICATORS_RESPONSIBLE', 'Calidad · Responsable de indicadores',
       'Captura los indicadores del SGC que tiene asignados en su unidad', m.id, TRUE, TRUE
  FROM public.modules m
 WHERE UPPER(m.code) = 'QUALITY'
   AND NOT EXISTS (SELECT 1 FROM public.roles r WHERE UPPER(r.code) = 'QUALITY_INDICATORS_RESPONSIBLE');

-- Autorizar fuera de plazo es solo del administrador del sistema.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
  FROM (VALUES
    ('QUALITY_ADMIN', 'QUALITY.INDICATORS.READ'),
    ('QUALITY_ADMIN', 'QUALITY.INDICATORS.CAPTURE'),
    ('QUALITY_ADMIN', 'QUALITY.INDICATORS.MANAGE'),
    ('QUALITY_INDICATORS_RESPONSIBLE', 'QUALITY.INDICATORS.READ'),
    ('QUALITY_INDICATORS_RESPONSIBLE', 'QUALITY.INDICATORS.CAPTURE'),
    ('ADMIN_SUPERUSER', 'QUALITY.INDICATORS.READ'),
    ('ADMIN_SUPERUSER', 'QUALITY.INDICATORS.UNLOCK')
  ) AS v(role_code, permission_code)
  JOIN public.roles r ON UPPER(r.code) = v.role_code
  JOIN public.permissions p ON UPPER(p.code) = v.permission_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
