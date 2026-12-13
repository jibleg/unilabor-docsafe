-- =============================================================================
-- Indicadores de desempeno analitico - Etapa 2: captura mensual por nivel.
--
-- Requiere 20261211_01. Se guardan SOLO los datos de entrada (CV, media, media
-- del grupo, origen de la media, n, lote); sesgo, indices, sigma, dictamen y
-- Westgard se recalculan en el servidor. Cada resultado guarda copia del limite
-- vigente ese mes, para que corregir un limite despues no cambie lo ya evaluado.
--
-- Es evidencia: sin DELETE. Toda correccion deja el valor anterior en
-- level_result_changes. 100 % aditivo e idempotente.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS analytical.level_results (
  id                  BIGSERIAL PRIMARY KEY,
  branch_analyte_id   BIGINT NOT NULL REFERENCES analytical.branch_analytes(id) ON DELETE RESTRICT,
  period_month        DATE NOT NULL CHECK (EXTRACT(DAY FROM period_month) = 1),
  level               SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 3),
  cv                  NUMERIC(10,4) NOT NULL CHECK (cv > 0),
  mean_value          NUMERIC(16,5) NOT NULL,
  group_mean          NUMERIC(16,5) NOT NULL CHECK (group_mean <> 0),
  mean_source         VARCHAR(20) NOT NULL
                        CHECK (mean_source IN ('PEER_MONTH', 'PEER_CUMULATIVE', 'METHOD_MONTH', 'METHOD_CUMULATIVE')),
  group_n             INTEGER NULL CHECK (group_n IS NULL OR group_n >= 0),
  lot                 TEXT NULL,
  notes               TEXT NULL,
  -- Copia del limite usado
  limit_id            BIGINT NOT NULL REFERENCES analytical.branch_analyte_limits(id) ON DELETE RESTRICT,
  source_name         TEXT NOT NULL,
  allowable_cv        NUMERIC(8,3) NULL,
  allowable_bias      NUMERIC(8,3) NULL,
  allowable_te        NUMERIC(8,3) NOT NULL,
  captured_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  captured_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_analytical_level_results UNIQUE (branch_analyte_id, period_month, level)
);
CREATE INDEX IF NOT EXISTS ix_analytical_level_results_month ON analytical.level_results (period_month);

CREATE TABLE IF NOT EXISTS analytical.level_result_changes (
  id                  BIGSERIAL PRIMARY KEY,
  level_result_id     BIGINT NOT NULL REFERENCES analytical.level_results(id) ON DELETE RESTRICT,
  previous_values     JSONB NOT NULL,
  new_values          JSONB NOT NULL,
  reason              TEXT NULL,
  changed_by_user_id  UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  changed_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_analytical_level_result_changes_result
  ON analytical.level_result_changes (level_result_id);

-- Evidencia: sin borrado fisico.
CREATE OR REPLACE FUNCTION analytical.forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'analytical: % es evidencia y no se puede borrar', TG_TABLE_NAME;
END $$;

DROP TRIGGER IF EXISTS trg_analytical_level_results_no_delete ON analytical.level_results;
CREATE TRIGGER trg_analytical_level_results_no_delete
  BEFORE DELETE ON analytical.level_results FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();

DROP TRIGGER IF EXISTS trg_analytical_level_result_changes_no_delete ON analytical.level_result_changes;
CREATE TRIGGER trg_analytical_level_result_changes_no_delete
  BEFORE DELETE ON analytical.level_result_changes FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();

COMMIT;
