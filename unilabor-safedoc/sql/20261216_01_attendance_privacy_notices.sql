-- =============================================================================
-- Aviso de privacidad de Control de Asistencias (datos biometricos) y su firma.
--   * privacy_notices: cada texto publicado es una version que ya no cambia.
--     A lo mas una version vigente (withdrawn_at IS NULL). Sin version vigente
--     nadie tiene que firmar y Mis vacaciones funciona sin candado.
--     enforced_from: dia desde el que, sin firma, no se puede solicitar
--     vacaciones (NULL = se pide la firma pero no bloquea). RH puede cambiarlo.
--   * privacy_notice_signatures: una firma por colaborador y version, inmutable.
-- Aditiva e idempotente. No publica ningun aviso.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS attendance.privacy_notices (
  id                    BIGSERIAL PRIMARY KEY,
  version               INTEGER NOT NULL UNIQUE CHECK (version > 0),
  title                 TEXT NOT NULL,
  body                  TEXT NOT NULL,
  content_sha256        TEXT NOT NULL,
  enforced_from         DATE NULL,
  published_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_by_user_id  UUID NOT NULL REFERENCES public.users(id),
  withdrawn_at          TIMESTAMPTZ NULL,
  withdrawn_by_user_id  UUID NULL REFERENCES public.users(id)
);

-- Solo una version vigente a la vez.
CREATE UNIQUE INDEX IF NOT EXISTS ux_attendance_privacy_notices_current
  ON attendance.privacy_notices ((TRUE)) WHERE withdrawn_at IS NULL;

CREATE TABLE IF NOT EXISTS attendance.privacy_notice_signatures (
  id                BIGSERIAL PRIMARY KEY,
  notice_id         BIGINT NOT NULL REFERENCES attendance.privacy_notices(id),
  employee_id       BIGINT NOT NULL REFERENCES public.employees(id),
  user_id           UUID NOT NULL REFERENCES public.users(id),
  -- Huella del texto que se firmo (misma del aviso) y de la imagen de la firma.
  content_sha256    TEXT NOT NULL,
  signature_path    TEXT NOT NULL,
  signature_sha256  TEXT NOT NULL,
  ip_address        TEXT NULL,
  signed_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_attendance_privacy_signature UNIQUE (notice_id, employee_id)
);
CREATE INDEX IF NOT EXISTS idx_attendance_privacy_signatures_employee
  ON attendance.privacy_notice_signatures (employee_id);

-- El aviso publicado no cambia de texto: mientras esta vigente solo admite
-- mover la fecha del bloqueo (enforced_from) o retirarse.
CREATE OR REPLACE FUNCTION attendance.guard_privacy_notice()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'attendance.privacy_notices: un aviso publicado no se puede borrar (id=%)', OLD.id;
  END IF;
  IF OLD.withdrawn_at IS NOT NULL
     OR (NEW.id, NEW.version, NEW.title, NEW.body, NEW.content_sha256, NEW.published_at, NEW.published_by_user_id)
        IS DISTINCT FROM
        (OLD.id, OLD.version, OLD.title, OLD.body, OLD.content_sha256, OLD.published_at, OLD.published_by_user_id)
  THEN
    RAISE EXCEPTION 'attendance.privacy_notices: el texto de un aviso publicado no cambia y un aviso retirado no se modifica (id=%)', OLD.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_attendance_privacy_notices_guard ON attendance.privacy_notices;
CREATE TRIGGER trg_attendance_privacy_notices_guard
  BEFORE UPDATE OR DELETE ON attendance.privacy_notices
  FOR EACH ROW EXECUTE PROCEDURE attendance.guard_privacy_notice();

CREATE OR REPLACE FUNCTION attendance.guard_privacy_signature()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'attendance.privacy_notice_signatures es evidencia inmutable (id=%)', OLD.id;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_attendance_privacy_signatures_guard ON attendance.privacy_notice_signatures;
CREATE TRIGGER trg_attendance_privacy_signatures_guard
  BEFORE UPDATE OR DELETE ON attendance.privacy_notice_signatures
  FOR EACH ROW EXECUTE PROCEDURE attendance.guard_privacy_signature();

COMMIT;
