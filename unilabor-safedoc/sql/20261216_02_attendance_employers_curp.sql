-- =============================================================================
-- Registro electronico de la jornada, Fase 1: datos obligatorios.
--   * attendance.employers: patrones (persona fisica o moral) con RFC y registro
--     patronal. No se borran: se desactivan.
--   * attendance.employee_employers: patron de cada colaborador con vigencia. Al
--     cambiar de patron, los dias anteriores conservan el que tenian.
--   * employee_profiles.curp: dato privado. Vive en el perfil de asistencias, no
--     en public.employees, para que no salga en otros modulos.
--   * Indice para hallar las checadas sin colaborador de un numero.
--   * Permiso ATTENDANCE.IDENTITY.MANAGE: ver y capturar la CURP completa. Lo
--     recibe quien ya puede editar la ficha (SCHEDULES.WRITE), solo al crearlo.
-- Aditiva e idempotente. Va ANTES del backend nuevo.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS attendance.employers (
  id                     BIGSERIAL PRIMARY KEY,
  person_type            TEXT NOT NULL CHECK (person_type IN ('individual', 'company')),
  legal_name             TEXT NOT NULL,
  tax_id                 TEXT NOT NULL,
  employer_registration  TEXT NULL,
  is_active              BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id     UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Persona fisica: 13 caracteres; persona moral: 12.
  CONSTRAINT ck_attendance_employers_tax_id CHECK (
    char_length(tax_id) = CASE person_type WHEN 'individual' THEN 13 ELSE 12 END)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_attendance_employers_tax_id ON attendance.employers (UPPER(tax_id));

CREATE TABLE IF NOT EXISTS attendance.employee_employers (
  id                  BIGSERIAL PRIMARY KEY,
  employee_id         BIGINT NOT NULL REFERENCES public.employees(id),
  employer_id         BIGINT NOT NULL REFERENCES attendance.employers(id),
  start_date          DATE NOT NULL,
  end_date            DATE NULL,
  created_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_attendance_employee_employers_dates CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT ux_attendance_employee_employers_start UNIQUE (employee_id, start_date)
);
-- A lo mas un patron sin fecha de fin por colaborador.
CREATE UNIQUE INDEX IF NOT EXISTS ux_attendance_employee_employers_open
  ON attendance.employee_employers (employee_id) WHERE end_date IS NULL;
CREATE INDEX IF NOT EXISTS ix_attendance_employee_employers_employer
  ON attendance.employee_employers (employer_id);

ALTER TABLE attendance.employee_profiles ADD COLUMN IF NOT EXISTS curp VARCHAR(18) NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_attendance_employee_profiles_curp
  ON attendance.employee_profiles (curp) WHERE curp IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_attendance_punches_unlinked_number
  ON attendance.punches (UPPER(device_employee_number), punched_at) WHERE employee_id IS NULL;

DO $$
DECLARE
  new_id BIGINT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.permissions WHERE UPPER(code) = 'ATTENDANCE.IDENTITY.MANAGE') THEN
    INSERT INTO public.permissions (code, module_id, resource, action, description)
    SELECT 'ATTENDANCE.IDENTITY.MANAGE', m.id, 'IDENTITY', 'MANAGE', 'Ver y capturar la CURP completa de los colaboradores'
      FROM public.modules m WHERE UPPER(m.code) = 'ATTENDANCE'
    RETURNING id INTO STRICT new_id;

    INSERT INTO public.role_permissions (role_id, permission_id)
    SELECT DISTINCT rp.role_id, new_id
      FROM public.role_permissions rp
      JOIN public.permissions p ON p.id = rp.permission_id
     WHERE UPPER(p.code) = 'ATTENDANCE.SCHEDULES.WRITE'
    ON CONFLICT (role_id, permission_id) DO NOTHING;
  END IF;
END $$;

COMMIT;
