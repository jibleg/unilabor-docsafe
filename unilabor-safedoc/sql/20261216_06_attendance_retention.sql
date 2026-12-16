-- =============================================================================
-- Registro electronico de la jornada, Fase 5: privacidad y conservacion.
--   * employee_profiles: fecha de baja y ultimo dia que se registra.
--   * Al dar de baja a un colaborador en RH se desactiva su registro de
--     asistencia y empieza a correr el plazo para eliminar sus biometricos.
--   * biometric_deletions: constancia de cada eliminacion. Solo insercion.
-- Checadas, resultados y bitacora no se tocan. Aditiva e idempotente. Va ANTES
-- del backend nuevo.
-- =============================================================================
BEGIN;

ALTER TABLE attendance.employee_profiles ADD COLUMN IF NOT EXISTS terminated_on DATE NULL;
-- Ultimo dia con registro: solo si estaba habilitado al causar baja.
ALTER TABLE attendance.employee_profiles ADD COLUMN IF NOT EXISTS tracked_until DATE NULL;

-- Bajas anteriores: la ultima modificacion de la ficha es la fecha mas cercana que se conserva.
UPDATE attendance.employee_profiles p
   SET terminated_on = e.updated_at::date,
       tracked_until = CASE WHEN p.is_enabled THEN e.updated_at::date END,
       is_enabled = FALSE
  FROM public.employees e
 WHERE e.id = p.employee_id AND NOT e.is_active AND p.terminated_on IS NULL;

CREATE OR REPLACE FUNCTION attendance.sync_employee_termination() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.is_active THEN
    -- Reingreso: RH vuelve a habilitar el registro desde la ficha.
    UPDATE attendance.employee_profiles SET terminated_on = NULL, tracked_until = NULL WHERE employee_id = NEW.id;
  ELSE
    UPDATE attendance.employee_profiles
       SET terminated_on = CURRENT_DATE,
           tracked_until = CASE WHEN is_enabled THEN CURRENT_DATE END,
           is_enabled = FALSE
     WHERE employee_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_attendance_employee_termination ON public.employees;
CREATE TRIGGER trg_attendance_employee_termination
  AFTER UPDATE OF is_active ON public.employees
  FOR EACH ROW WHEN (OLD.is_active IS DISTINCT FROM NEW.is_active)
  EXECUTE PROCEDURE attendance.sync_employee_termination();

CREATE TABLE IF NOT EXISTS attendance.biometric_deletions (
  id                   BIGSERIAL PRIMARY KEY,
  employee_id          BIGINT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  terminated_on        DATE NOT NULL,
  due_on               DATE NOT NULL,
  -- Versiones de la foto de rostro eliminadas del servidor.
  face_files           INTEGER NOT NULL CHECK (face_files >= 0),
  reason               TEXT NOT NULL CHECK (CHAR_LENGTH(BTRIM(reason)) >= 5),
  deleted_by_user_id   UUID NOT NULL REFERENCES public.users(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_attendance_biometric_deletions UNIQUE (employee_id, terminated_on)
);

DROP TRIGGER IF EXISTS trg_attendance_biometric_deletions_guard ON attendance.biometric_deletions;
CREATE TRIGGER trg_attendance_biometric_deletions_guard
  BEFORE UPDATE OR DELETE ON attendance.biometric_deletions
  FOR EACH ROW EXECUTE PROCEDURE attendance.guard_append_only();

COMMIT;
