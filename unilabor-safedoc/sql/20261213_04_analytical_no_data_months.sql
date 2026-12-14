-- =============================================================================
-- Indicadores de desempeno analitico - mes sin datos con justificacion.
--
-- Requiere 20261213_03. Un analito-sucursal puede quedar un mes sin resultados de
-- control por una causa ajena a la captura (equipo fuera de servicio, falta de
-- material de control o de reactivo...). Se registra el motivo para que el hueco
-- quede explicado (ISO 15189, ANA-PRC-003), el cierre mensual del area pueda
-- firmarse y el recordatorio de captura no insista.
--
-- Solo se registra si el mes no tiene niveles capturados. Es evidencia: no se
-- borra; si despues aparecen los datos, se ANULA con motivo y se captura.
-- Compatible con PostgreSQL 10 (EXECUTE PROCEDURE). 100 % aditivo e idempotente.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS analytical.no_data_months (
  id                   BIGSERIAL PRIMARY KEY,
  branch_analyte_id    BIGINT NOT NULL REFERENCES analytical.branch_analytes(id) ON DELETE RESTRICT,
  period_month         DATE NOT NULL CHECK (EXTRACT(DAY FROM period_month) = 1),
  reason               VARCHAR(30) NOT NULL
                         CHECK (reason IN ('EQUIPMENT_DOWN', 'NO_CONTROL_MATERIAL', 'NO_REAGENT', 'OTHER')),
  explanation          TEXT NOT NULL CHECK (char_length(btrim(explanation)) >= 10),
  -- Equipo involucrado (Gestion de Activos); opcional.
  asset_id             BIGINT NULL REFERENCES public.helpdesk_assets(id) ON DELETE RESTRICT,
  recorded_by_user_id  UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  recorded_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  voided_at            TIMESTAMPTZ NULL,
  voided_by_user_id    UUID NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  void_reason          TEXT NULL,
  CONSTRAINT ck_analytical_no_data_void CHECK (
    (voided_at IS NULL AND voided_by_user_id IS NULL AND void_reason IS NULL)
    OR (voided_at IS NOT NULL AND voided_by_user_id IS NOT NULL AND char_length(btrim(void_reason)) >= 5)
  )
);

-- Una justificacion vigente por analito-sucursal y mes.
CREATE UNIQUE INDEX IF NOT EXISTS ux_analytical_no_data_live
  ON analytical.no_data_months (branch_analyte_id, period_month) WHERE voided_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_analytical_no_data_month
  ON analytical.no_data_months (period_month);

-- Evidencia: sin borrado fisico.
DROP TRIGGER IF EXISTS trg_analytical_no_data_months_no_delete ON analytical.no_data_months;
CREATE TRIGGER trg_analytical_no_data_months_no_delete
  BEFORE DELETE ON analytical.no_data_months FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();

COMMIT;
