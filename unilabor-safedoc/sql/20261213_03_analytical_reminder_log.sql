-- =============================================================================
-- Indicadores de desempeno analitico - avisos por correo.
--
-- Requiere 20261213_02. Los avisos por evento (seguimiento enviado, devuelto,
-- firma pendiente...) salen al momento y quedan en la bandeja de salida general
-- (outbound_messages). Los recordatorios programados (captura del mes pendiente,
-- resumen semanal de pendientes) se registran aqui para no repetirlos: una fila
-- por tipo, periodo y usuario. Se reclama la fila ANTES de enviar
-- (INSERT ... ON CONFLICT DO NOTHING), asi un reinicio o dos procesos no duplican
-- el correo. 100 % aditivo e idempotente.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS analytical.reminder_log (
  id          BIGSERIAL PRIMARY KEY,
  kind        VARCHAR(30) NOT NULL CHECK (kind IN ('CAPTURE_DUE', 'WEEKLY_DIGEST')),
  -- Periodo del recordatorio: 'AAAA-MM' (captura) o 'AAAA-MM-DD' del lunes (resumen semanal).
  period_key  VARCHAR(10) NOT NULL,
  user_id     UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  email       TEXT NULL,
  sent        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_analytical_reminder_log UNIQUE (kind, period_key, user_id)
);

-- Evidencia de envio: sin borrado fisico.
DROP TRIGGER IF EXISTS trg_analytical_reminder_log_no_delete ON analytical.reminder_log;
CREATE TRIGGER trg_analytical_reminder_log_no_delete
  BEFORE DELETE ON analytical.reminder_log FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();

COMMIT;
