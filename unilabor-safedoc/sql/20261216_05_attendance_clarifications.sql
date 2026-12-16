-- =============================================================================
-- Registro electronico de la jornada, Fase 4: «Mi asistencia».
--   * clarifications: aclaraciones que pide el colaborador sobre un dia ya
--     cerrado. La solicitud no se edita ni se borra; RH solo registra su respuesta,
--     una vez. Aceptar crea checadas manuales o una incidencia: las checadas
--     originales no se tocan.
--   * Permiso ATTENDANCE.SELF.RECORDS: lo recibe, solo al crearlo, quien ya tiene
--     «Mis vacaciones» (ATTENDANCE.SELF.VACATIONS).
-- Aditiva e idempotente. Va ANTES del backend nuevo.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS attendance.clarifications (
  id                    BIGSERIAL PRIMARY KEY,
  employee_id           BIGINT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  work_date             DATE NOT NULL,
  kind                  TEXT NOT NULL CHECK (kind IN ('missing_in', 'missing_out', 'wrong_time', 'absence', 'other')),
  requested_in          TIME NULL,
  requested_out         TIME NULL,
  comment               TEXT NOT NULL CHECK (CHAR_LENGTH(BTRIM(comment)) >= 5),
  -- Fecha limite que regia al enviarla.
  deadline              DATE NOT NULL,
  file_path             TEXT NULL,
  original_file_name    TEXT NULL,
  mime_type             TEXT NULL,
  size_bytes            INTEGER NULL,
  status                TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  response              TEXT NULL,
  resolved_by_user_id   UUID NULL REFERENCES public.users(id),
  resolved_at           TIMESTAMPTZ NULL,
  -- Lo que se creo al aceptar.
  punch_ids             BIGINT[] NOT NULL DEFAULT '{}',
  incident_id           BIGINT NULL REFERENCES attendance.incidents(id),
  created_by_user_id    UUID NOT NULL REFERENCES public.users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_attendance_clarifications_resolution CHECK (
    (status = 'pending' AND resolved_at IS NULL AND resolved_by_user_id IS NULL)
    OR (status <> 'pending' AND resolved_at IS NOT NULL AND resolved_by_user_id IS NOT NULL)),
  CONSTRAINT ck_attendance_clarifications_reject_reason CHECK (
    status <> 'rejected' OR CHAR_LENGTH(BTRIM(COALESCE(response, ''))) >= 5)
);
CREATE INDEX IF NOT EXISTS ix_attendance_clarifications_employee ON attendance.clarifications (employee_id, work_date DESC);
CREATE INDEX IF NOT EXISTS ix_attendance_clarifications_status ON attendance.clarifications (status, created_at DESC);
-- Una sola pendiente por dia.
CREATE UNIQUE INDEX IF NOT EXISTS ux_attendance_clarifications_pending
  ON attendance.clarifications (employee_id, work_date) WHERE status = 'pending';

CREATE OR REPLACE FUNCTION attendance.guard_clarification() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las aclaraciones no se borran';
  END IF;
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'La aclaracion ya fue respondida';
  END IF;
  IF (NEW.id, NEW.employee_id, NEW.work_date, NEW.kind, NEW.requested_in, NEW.requested_out, NEW.comment, NEW.deadline,
      NEW.file_path, NEW.original_file_name, NEW.mime_type, NEW.size_bytes, NEW.created_by_user_id, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.employee_id, OLD.work_date, OLD.kind, OLD.requested_in, OLD.requested_out, OLD.comment, OLD.deadline,
      OLD.file_path, OLD.original_file_name, OLD.mime_type, OLD.size_bytes, OLD.created_by_user_id, OLD.created_at) THEN
    RAISE EXCEPTION 'La solicitud de aclaracion no se modifica';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_attendance_clarifications_guard ON attendance.clarifications;
CREATE TRIGGER trg_attendance_clarifications_guard
  BEFORE UPDATE OR DELETE ON attendance.clarifications
  FOR EACH ROW EXECUTE PROCEDURE attendance.guard_clarification();

DO $$
DECLARE
  new_id BIGINT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.permissions WHERE UPPER(code) = 'ATTENDANCE.SELF.RECORDS') THEN
    INSERT INTO public.permissions (code, module_id, resource, action, description)
    SELECT 'ATTENDANCE.SELF.RECORDS', m.id, 'SELF', 'RECORDS',
           'Ver «Mi asistencia»: consultar los registros propios y pedir aclaraciones'
      FROM public.modules m WHERE UPPER(m.code) = 'ATTENDANCE'
    RETURNING id INTO STRICT new_id;

    INSERT INTO public.role_permissions (role_id, permission_id)
    SELECT DISTINCT rp.role_id, new_id
      FROM public.role_permissions rp
      JOIN public.permissions p ON p.id = rp.permission_id
     WHERE UPPER(p.code) = 'ATTENDANCE.SELF.VACATIONS'
    ON CONFLICT (role_id, permission_id) DO NOTHING;
  END IF;
END $$;

COMMIT;
