-- =============================================================================
-- Indicadores del SGC (SGC-REG-023) - recordatorio por correo antes de vencer.
--
-- Requiere 20261215_03. Una fila por indicador-unidad, periodo, fecha limite y
-- responsable: evita repetir el correo. Si Calidad cambia el plazo, la fecha
-- limite es otra y se vuelve a avisar. Si el envio falla (sent = FALSE) se
-- reintenta al dia siguiente, mientras no venza. 100 % aditivo e idempotente.
-- Va ANTES del backend nuevo; el backend anterior sigue funcionando con ella.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS quality_indicators.reminder_log (
  id                   BIGSERIAL PRIMARY KEY,
  branch_indicator_id  BIGINT NOT NULL REFERENCES quality_indicators.branch_indicators(id) ON DELETE RESTRICT,
  period_start         DATE NOT NULL CHECK (EXTRACT(DAY FROM period_start) = 1),
  due_date             DATE NOT NULL,
  user_id              UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  email                TEXT NOT NULL,
  sent                 BOOLEAN NOT NULL DEFAULT FALSE,
  last_attempt_on      DATE NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_quality_indicator_reminder UNIQUE (branch_indicator_id, period_start, due_date, user_id)
);

-- Evidencia de envio: sin borrado fisico.
DROP TRIGGER IF EXISTS trg_no_delete ON quality_indicators.reminder_log;
CREATE TRIGGER trg_no_delete BEFORE DELETE ON quality_indicators.reminder_log
  FOR EACH ROW EXECUTE PROCEDURE quality_indicators.forbid_delete();

COMMIT;
