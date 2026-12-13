-- =============================================================================
-- Indicadores de desempeno analitico - Reglas de control (Westgard) versionadas.
--
-- Requiere 20261211_02. La tabla sigma -> reglas del ANA-PRC-003 (p. 53) deja
-- de vivir en el codigo: es un catalogo con version del documento y vigencia
-- por mes. Cada resultado guarda la version con la que se evaluo, para que un
-- cambio de procedimiento no altere los meses ya registrados.
--
-- Las versiones y sus reglas son evidencia: sin DELETE y las reglas de una
-- version no se modifican (un cambio = version nueva). 100 % aditivo e
-- idempotente.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS analytical.westgard_policies (
  id                  BIGSERIAL PRIMARY KEY,
  document_code       TEXT NOT NULL DEFAULT 'ANA-PRC-003',
  document_version    TEXT NOT NULL CHECK (length(btrim(document_version)) > 0),
  valid_from          DATE NOT NULL CHECK (EXTRACT(DAY FROM valid_from) = 1),
  notes               TEXT NULL,
  created_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_analytical_westgard_policies_valid_from UNIQUE (valid_from)
);

-- min_sigma NULL = «sigma menor a todos los umbrales» (un renglon por numero de niveles).
CREATE TABLE IF NOT EXISTS analytical.westgard_policy_rules (
  id           BIGSERIAL PRIMARY KEY,
  policy_id    BIGINT NOT NULL REFERENCES analytical.westgard_policies(id) ON DELETE RESTRICT,
  level_count  SMALLINT NOT NULL CHECK (level_count IN (2, 3)),
  min_sigma    NUMERIC(5,2) NULL,
  rules        TEXT NOT NULL CHECK (length(btrim(rules)) > 0),
  n            SMALLINT NOT NULL CHECK (n BETWEEN 1 AND 20),
  r            SMALLINT NOT NULL CHECK (r BETWEEN 1 AND 10)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_analytical_westgard_policy_rules
  ON analytical.westgard_policy_rules (policy_id, level_count, COALESCE(min_sigma, -9999));

-- Version inicial: tabla de la p. 53 del ANA-PRC-003, vigente para todo lo registrado.
INSERT INTO analytical.westgard_policies (document_code, document_version, valid_from, notes)
SELECT 'ANA-PRC-003', 'Vigente (p. 53)', DATE '2000-01-01',
       'Tabla cargada del ANA-PRC-003 p. 53 al crear el modulo. Actualice la version del documento si aplica.'
 WHERE NOT EXISTS (SELECT 1 FROM analytical.westgard_policies WHERE valid_from = DATE '2000-01-01');

INSERT INTO analytical.westgard_policy_rules (policy_id, level_count, min_sigma, rules, n, r)
SELECT p.id, v.level_count, v.min_sigma, v.rules, v.n, v.r
  FROM analytical.westgard_policies p
 CROSS JOIN (VALUES
   (2::smallint, 6.00::numeric, '13s', 2::smallint, 1::smallint),
   (2, 5.00, '13s / 22s / R4s', 2, 1),
   (2, 4.00, '13s / 22s / R4s / 41s', 4, 1),
   (2, NULL, '13s / 22s / R4s / 41s / 8x', 4, 2),
   (3, 6.00, '13s', 3, 1),
   (3, 5.00, '13s / 2de32s / R4s', 3, 1),
   (3, 4.00, '13s / 2de32s / R4s / 31s', 3, 1),
   (3, NULL, '13s / 2de32s / R4s / 31s / 6x', 6, 1)
 ) AS v(level_count, min_sigma, rules, n, r)
 WHERE p.valid_from = DATE '2000-01-01'
   AND NOT EXISTS (SELECT 1 FROM analytical.westgard_policy_rules x WHERE x.policy_id = p.id);

-- Copia de la version usada en cada resultado.
ALTER TABLE analytical.level_results
  ADD COLUMN IF NOT EXISTS westgard_policy_id BIGINT NULL REFERENCES analytical.westgard_policies(id) ON DELETE RESTRICT;
UPDATE analytical.level_results r
   SET westgard_policy_id = (SELECT p.id FROM analytical.westgard_policies p
                              WHERE p.valid_from <= r.period_month ORDER BY p.valid_from DESC LIMIT 1)
 WHERE r.westgard_policy_id IS NULL;
ALTER TABLE analytical.level_results ALTER COLUMN westgard_policy_id SET NOT NULL;

-- Evidencia: sin borrado; las reglas de una version no cambian.
DROP TRIGGER IF EXISTS trg_analytical_westgard_policies_no_delete ON analytical.westgard_policies;
CREATE TRIGGER trg_analytical_westgard_policies_no_delete
  BEFORE DELETE ON analytical.westgard_policies FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();

CREATE OR REPLACE FUNCTION analytical.forbid_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'analytical: % no se modifica; registre una version nueva', TG_TABLE_NAME;
END $$;

DROP TRIGGER IF EXISTS trg_analytical_westgard_policy_rules_no_delete ON analytical.westgard_policy_rules;
CREATE TRIGGER trg_analytical_westgard_policy_rules_no_delete
  BEFORE DELETE ON analytical.westgard_policy_rules FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();
DROP TRIGGER IF EXISTS trg_analytical_westgard_policy_rules_no_update ON analytical.westgard_policy_rules;
CREATE TRIGGER trg_analytical_westgard_policy_rules_no_update
  BEFORE UPDATE ON analytical.westgard_policy_rules FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_update();

COMMIT;
