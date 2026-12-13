-- =============================================================================
-- Indicadores de desempeno analitico - Etapa 5: cierre mensual con firmas.
--
-- Requiere 20261213_01. Un ANA-REG-053 por sede, area de proceso y mes (como el
-- Excel), firmado en orden por tres personas distintas, cada una en su sesion
-- y con trazo (decision de la Coordinacion de Sistemas, 13-dic-2026):
--   ELABORATED  Elaboro  ANALYTICAL.CATALOG.MANAGE  (todo capturado y ningun seguimiento pendiente)
--   REVIEWED    Reviso   ANALYTICAL.RESULTS.REVIEW
--   APPROVED    Aprobo   ANALYTICAL.RESULTS.AUTHORIZE (todos los seguimientos del mes cerrados)
-- Con la primera firma la captura del mes queda bloqueada; con la ultima se
-- genera y archiva el PDF. Reabrir (AUTHORIZE, con motivo) invalida las firmas
-- sin borrarlas; al volver a firmar se crea la version siguiente y el PDF
-- anterior se conserva.
--
-- Todo es evidencia: sin DELETE. 100 % aditivo e idempotente.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS analytical.monthly_closures (
  id                   BIGSERIAL PRIMARY KEY,
  branch_id            BIGINT NOT NULL REFERENCES public.helpdesk_asset_units(id) ON DELETE RESTRICT,
  area_id              BIGINT NOT NULL REFERENCES analytical.areas(id) ON DELETE RESTRICT,
  period_month         DATE NOT NULL CHECK (EXTRACT(DAY FROM period_month) = 1),
  version              SMALLINT NOT NULL CHECK (version >= 1),
  status               VARCHAR(12) NOT NULL DEFAULT 'SIGNING' CHECK (status IN ('SIGNING', 'CLOSED', 'REOPENED')),
  pdf_path             TEXT NULL,
  pdf_sha256           TEXT NULL,
  closed_at            TIMESTAMPTZ NULL,
  reopened_at          TIMESTAMPTZ NULL,
  reopened_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  reopen_reason        TEXT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_analytical_monthly_closures_version UNIQUE (branch_id, area_id, period_month, version)
);
-- Un solo cierre vigente (en firma o cerrado) por sede, area y mes.
CREATE UNIQUE INDEX IF NOT EXISTS ux_analytical_monthly_closures_live
  ON analytical.monthly_closures (branch_id, area_id, period_month) WHERE status <> 'REOPENED';

CREATE TABLE IF NOT EXISTS analytical.closure_signatures (
  id                   BIGSERIAL PRIMARY KEY,
  closure_id           BIGINT NOT NULL REFERENCES analytical.monthly_closures(id) ON DELETE RESTRICT,
  slot                 VARCHAR(12) NOT NULL CHECK (slot IN ('ELABORATED', 'REVIEWED', 'APPROVED')),
  user_id              UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  signer_name          TEXT NOT NULL,
  signer_title         TEXT NOT NULL CHECK (length(btrim(signer_title)) > 0),
  signature_path       TEXT NOT NULL,
  signature_sha256     TEXT NOT NULL,
  ip_address           TEXT NULL,
  user_agent           TEXT NULL,
  signed_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  invalidated_at       TIMESTAMPTZ NULL,
  CONSTRAINT ux_analytical_closure_signatures_slot UNIQUE (closure_id, slot)
);

DROP TRIGGER IF EXISTS trg_analytical_monthly_closures_no_delete ON analytical.monthly_closures;
CREATE TRIGGER trg_analytical_monthly_closures_no_delete
  BEFORE DELETE ON analytical.monthly_closures FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();
DROP TRIGGER IF EXISTS trg_analytical_closure_signatures_no_delete ON analytical.closure_signatures;
CREATE TRIGGER trg_analytical_closure_signatures_no_delete
  BEFORE DELETE ON analytical.closure_signatures FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();

COMMIT;
