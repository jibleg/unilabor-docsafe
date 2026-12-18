-- =============================================================================
-- Consentimiento para usar los datos biometricos de un colaborador ACTIVO.
--   * employee_profiles.biometrics_withdrawn_at: desde cuando esta retirado el
--     consentimiento; NULL = puede usar rostro y huella. Mientras tenga fecha,
--     no se da de alta en ningun reloj ni se guarda su foto.
--   * biometric_consent_events: constancia de cada retiro (lo registra RH) y de
--     cada nueva autorizacion (la firma el colaborador). Solo insercion.
-- Checadas, resultados y firmas del aviso no se tocan. Aditiva e idempotente.
-- Va ANTES del backend nuevo.
-- =============================================================================
BEGIN;

ALTER TABLE attendance.employee_profiles ADD COLUMN IF NOT EXISTS biometrics_withdrawn_at TIMESTAMPTZ NULL;

CREATE TABLE IF NOT EXISTS attendance.biometric_consent_events (
  id                BIGSERIAL PRIMARY KEY,
  employee_id       BIGINT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  event             TEXT NOT NULL CHECK (event IN ('withdrawn', 'granted')),
  -- Retiro: motivo y versiones de la foto de rostro eliminadas del servidor.
  reason            TEXT NULL,
  face_files        INTEGER NULL CHECK (face_files >= 0),
  -- Autorizacion: aviso vigente y firma del colaborador.
  notice_id         BIGINT NULL REFERENCES attendance.privacy_notices(id),
  signature_path    TEXT NULL,
  signature_sha256  TEXT NULL,
  ip_address        TEXT NULL,
  user_id           UUID NOT NULL REFERENCES public.users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_attendance_biometric_consent_event CHECK (
    (event = 'withdrawn' AND CHAR_LENGTH(BTRIM(reason)) >= 5 AND face_files IS NOT NULL)
    OR (event = 'granted' AND notice_id IS NOT NULL AND signature_path IS NOT NULL AND signature_sha256 IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_attendance_biometric_consent_employee
  ON attendance.biometric_consent_events (employee_id, id);

DROP TRIGGER IF EXISTS trg_attendance_biometric_consent_guard ON attendance.biometric_consent_events;
CREATE TRIGGER trg_attendance_biometric_consent_guard
  BEFORE UPDATE OR DELETE ON attendance.biometric_consent_events
  FOR EACH ROW EXECUTE PROCEDURE attendance.guard_append_only();

COMMIT;
