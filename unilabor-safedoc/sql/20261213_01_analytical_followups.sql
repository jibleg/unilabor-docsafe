-- =============================================================================
-- Indicadores de desempeno analitico - Etapa 4: seguimiento de alertas.
--
-- Requiere 20261211_04. ANA-PRC-003 V.1 (p. 14 y p. 50): ante un incumplimiento
-- de la especificacion se evalua el impacto en los resultados de pacientes, se
-- identifica la causa y se realizan acciones (ISO 15189:2022 7.5 y 8.7), y queda
-- evidencia de la revision mensual de tendencias.
--
-- Decisiones (Coordinacion de Sistemas, 13-dic-2026):
--  * Nivel fuera de criterio (LEVEL_OUT)          -> ficha de incumplimiento
--    (impacto, causa, acciones; folios ANA-REG-062 / SGC-REG-006 con adjunto).
--  * Sigma < 4, nivel con sigma < 4, cambio de regla y tendencia -> revision
--    con comentario.
--  * Llena el quimico asignado; cierra quien tenga ANALYTICAL.RESULTS.REVIEW.
--  * Tendencia: mismo nivel, N meses seguidos con ICV, IS o IET >= umbral
--    (IS siempre del mismo lado). Umbral y meses configurables (0.8 y 3).
--
-- Todo es evidencia: sin DELETE. Una alerta que desaparece al corregir la
-- captura anula su seguimiento (no lo borra). 100 % aditivo e idempotente.
-- =============================================================================
BEGIN;

-- Criterio de tendencia (un solo renglon, id = 1).
CREATE TABLE IF NOT EXISTS analytical.trend_settings (
  id                  SMALLINT PRIMARY KEY CHECK (id = 1),
  index_threshold     NUMERIC(4,2) NOT NULL CHECK (index_threshold > 0 AND index_threshold <= 1),
  consecutive_months  SMALLINT NOT NULL CHECK (consecutive_months BETWEEN 2 AND 12),
  updated_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO analytical.trend_settings (id, index_threshold, consecutive_months)
VALUES (1, 0.80, 3)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS analytical.followups (
  id                    BIGSERIAL PRIMARY KEY,
  branch_analyte_id     BIGINT NOT NULL REFERENCES analytical.branch_analytes(id) ON DELETE RESTRICT,
  period_month          DATE NOT NULL CHECK (EXTRACT(DAY FROM period_month) = 1),
  alert_code            VARCHAR(30) NOT NULL
                        CHECK (alert_code IN ('LEVEL_OUT', 'LEVEL_SIGMA_BELOW_4', 'SIGMA_BELOW_4', 'RULE_CHANGED', 'TREND')),
  level                 SMALLINT NULL CHECK (level IS NULL OR level BETWEEN 1 AND 3),
  kind                  VARCHAR(15) NOT NULL CHECK (kind IN ('NONCONFORMITY', 'REVIEW')),
  status                VARCHAR(15) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'SUBMITTED', 'CLOSED', 'VOIDED')),
  -- Copia de la alerta tal como se detecto (mensaje y detalle).
  alert_message         TEXT NOT NULL,
  alert_detail          JSONB NULL,
  -- Lo que llena el quimico.
  analyst_comment       TEXT NULL,
  patient_impact        VARCHAR(20) NULL CHECK (patient_impact IN ('NONE', 'NOT_SIGNIFICANT', 'SIGNIFICANT')),
  impact_assessment     TEXT NULL,
  cause                 TEXT NULL,
  reg062_folio          TEXT NULL,
  reg006_folio          TEXT NULL,
  submitted_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  submitted_at          TIMESTAMPTZ NULL,
  -- Cierre del revisor.
  review_note           TEXT NULL,
  effective             BOOLEAN NULL,
  reviewed_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at           TIMESTAMPTZ NULL,
  void_reason           TEXT NULL,
  updated_by_user_id    UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_analytical_followups_alert
  ON analytical.followups (branch_analyte_id, period_month, alert_code, COALESCE(level, 0));
CREATE INDEX IF NOT EXISTS ix_analytical_followups_status ON analytical.followups (status, period_month);

CREATE TABLE IF NOT EXISTS analytical.followup_actions (
  id                  BIGSERIAL PRIMARY KEY,
  followup_id         BIGINT NOT NULL REFERENCES analytical.followups(id) ON DELETE RESTRICT,
  action_type         VARCHAR(15) NOT NULL CHECK (action_type IN ('CORRECTION', 'CORRECTIVE', 'PREVENTIVE')),
  description         TEXT NOT NULL CHECK (length(btrim(description)) > 0),
  responsible         TEXT NOT NULL CHECK (length(btrim(responsible)) > 0),
  due_date            DATE NOT NULL,
  done_on             DATE NULL,
  cancelled_at        TIMESTAMPTZ NULL,
  cancel_reason       TEXT NULL,
  created_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_analytical_followup_actions ON analytical.followup_actions (followup_id);

CREATE TABLE IF NOT EXISTS analytical.followup_attachments (
  id                  BIGSERIAL PRIMARY KEY,
  followup_id         BIGINT NOT NULL REFERENCES analytical.followups(id) ON DELETE RESTRICT,
  category            VARCHAR(15) NOT NULL CHECK (category IN ('ANA_REG_062', 'SGC_REG_006', 'OTHER')),
  title               TEXT NOT NULL CHECK (length(btrim(title)) > 0),
  file_path           TEXT NOT NULL,
  original_name       TEXT NOT NULL,
  mime_type           TEXT NOT NULL,
  size_bytes          BIGINT NOT NULL,
  uploaded_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  uploaded_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  voided_at           TIMESTAMPTZ NULL,
  voided_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  void_reason         TEXT NULL
);
CREATE INDEX IF NOT EXISTS ix_analytical_followup_attachments ON analytical.followup_attachments (followup_id);

-- Bitacora de cada seguimiento (user_id NULL = el sistema al guardar la captura).
CREATE TABLE IF NOT EXISTS analytical.followup_events (
  id           BIGSERIAL PRIMARY KEY,
  followup_id  BIGINT NOT NULL REFERENCES analytical.followups(id) ON DELETE RESTRICT,
  event        VARCHAR(20) NOT NULL
               CHECK (event IN ('CREATED', 'UPDATED', 'SUBMITTED', 'RETURNED', 'CLOSED', 'VOIDED', 'REOPENED',
                                'ACTION_ADDED', 'ACTION_UPDATED', 'ATTACHMENT_ADDED', 'ATTACHMENT_VOIDED')),
  note         TEXT NULL,
  user_id      UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_analytical_followup_events ON analytical.followup_events (followup_id, created_at);

-- Evidencia: sin borrado.
DROP TRIGGER IF EXISTS trg_analytical_followups_no_delete ON analytical.followups;
CREATE TRIGGER trg_analytical_followups_no_delete
  BEFORE DELETE ON analytical.followups FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();
DROP TRIGGER IF EXISTS trg_analytical_followup_actions_no_delete ON analytical.followup_actions;
CREATE TRIGGER trg_analytical_followup_actions_no_delete
  BEFORE DELETE ON analytical.followup_actions FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();
DROP TRIGGER IF EXISTS trg_analytical_followup_attachments_no_delete ON analytical.followup_attachments;
CREATE TRIGGER trg_analytical_followup_attachments_no_delete
  BEFORE DELETE ON analytical.followup_attachments FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();
DROP TRIGGER IF EXISTS trg_analytical_followup_events_no_delete ON analytical.followup_events;
CREATE TRIGGER trg_analytical_followup_events_no_delete
  BEFORE DELETE ON analytical.followup_events FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();
DROP TRIGGER IF EXISTS trg_analytical_followup_events_no_update ON analytical.followup_events;
CREATE TRIGGER trg_analytical_followup_events_no_update
  BEFORE UPDATE ON analytical.followup_events FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_update();

COMMIT;
