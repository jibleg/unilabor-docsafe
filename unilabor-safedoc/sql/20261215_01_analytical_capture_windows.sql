-- =============================================================================
-- Indicadores de desempeno analitico - periodo de captura por analito y sucursal.
--
-- Requiere 20261213_04. Cada analito-sucursal puede tener un periodo mensual de
-- captura: el mes M se captura en el mes M+1, del dia/hora de apertura al dia/hora
-- de cierre (hora del centro de Mexico). El horario es CONTINUOUS (abierta sin
-- interrupcion, noches incluidas; por defecto) o DAILY (solo entre esas horas cada
-- dia del periodo). Sin periodo definido no hay restriccion.
-- Fuera del periodo solo se captura con una apertura extraordinaria, que pide el
-- permiso ANALYTICAL.CAPTURE.UNLOCK, un motivo y una fecha limite; es evidencia:
-- no se borra, se cierra antes de tiempo. Los dias van de 1 a 28 para que existan
-- en todos los meses.
-- Compatible con PostgreSQL 10 (EXECUTE PROCEDURE). 100 % aditivo e idempotente.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS analytical.capture_windows (
  branch_analyte_id   BIGINT PRIMARY KEY REFERENCES analytical.branch_analytes(id) ON DELETE RESTRICT,
  schedule_mode       VARCHAR(12) NOT NULL DEFAULT 'CONTINUOUS' CHECK (schedule_mode IN ('CONTINUOUS', 'DAILY')),
  open_day            SMALLINT NOT NULL CHECK (open_day BETWEEN 1 AND 28),
  open_time           TIME NOT NULL,
  close_day           SMALLINT NOT NULL CHECK (close_day BETWEEN 1 AND 28),
  close_time          TIME NOT NULL,
  -- FALSE = se quito el limite (la captura vuelve a quedar sin restriccion).
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by_user_id  UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_analytical_capture_window_order CHECK (
    (schedule_mode = 'CONTINUOUS' AND (open_day, open_time) < (close_day, close_time))
    OR (schedule_mode = 'DAILY' AND open_day <= close_day AND open_time < close_time)
  )
);

CREATE TABLE IF NOT EXISTS analytical.capture_extensions (
  id                 BIGSERIAL PRIMARY KEY,
  branch_analyte_id  BIGINT NOT NULL REFERENCES analytical.branch_analytes(id) ON DELETE RESTRICT,
  period_month       DATE NOT NULL CHECK (EXTRACT(DAY FROM period_month) = 1),
  reason             TEXT NOT NULL CHECK (char_length(btrim(reason)) >= 10),
  opened_by_user_id  UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  opened_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closes_at          TIMESTAMPTZ NOT NULL,
  -- Cierre anticipado (antes de closes_at).
  ended_at           TIMESTAMPTZ NULL,
  ended_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  CONSTRAINT ck_analytical_capture_extension_dates CHECK (closes_at > opened_at),
  CONSTRAINT ck_analytical_capture_extension_end CHECK ((ended_at IS NULL) = (ended_by_user_id IS NULL))
);

CREATE INDEX IF NOT EXISTS ix_analytical_capture_extensions_month
  ON analytical.capture_extensions (branch_analyte_id, period_month);

DROP TRIGGER IF EXISTS trg_analytical_capture_windows_no_delete ON analytical.capture_windows;
CREATE TRIGGER trg_analytical_capture_windows_no_delete
  BEFORE DELETE ON analytical.capture_windows FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();
DROP TRIGGER IF EXISTS trg_analytical_capture_extensions_no_delete ON analytical.capture_extensions;
CREATE TRIGGER trg_analytical_capture_extensions_no_delete
  BEFORE DELETE ON analytical.capture_extensions FOR EACH ROW EXECUTE PROCEDURE analytical.forbid_delete();

INSERT INTO public.permissions (code, module_id, resource, action, description)
SELECT 'ANALYTICAL.CAPTURE.UNLOCK', m.id, 'CAPTURE', 'UNLOCK',
       'Abrir la captura de un analito fuera de su periodo (apertura extraordinaria)'
  FROM public.modules m
 WHERE UPPER(m.code) = 'ANALYTICAL'
   AND NOT EXISTS (SELECT 1 FROM public.permissions p WHERE UPPER(p.code) = 'ANALYTICAL.CAPTURE.UNLOCK');

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
  FROM public.roles r
  JOIN public.permissions p ON UPPER(p.code) = 'ANALYTICAL.CAPTURE.UNLOCK'
 WHERE UPPER(r.code) IN ('ANALYTICAL_ADMIN', 'ADMIN_SUPERUSER')
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
