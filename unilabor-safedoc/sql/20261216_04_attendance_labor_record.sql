-- =============================================================================
-- Registro electronico de la jornada, Fase 3: documento para la autoridad.
--   * labor_record_exports: cada emision con folio, alcance, huellas de sus tres
--     archivos (PDF, CSV, JSON) y sello del servidor. Solo insercion.
--   * Permiso ATTENDANCE.LABOR_RECORD.EXPORT: lo recibe, solo al crearlo, quien
--     ya ve la CURP completa (ATTENDANCE.IDENTITY.MANAGE), porque el documento la lleva.
-- Aditiva e idempotente. Va ANTES del backend nuevo y despues de 20261216_03
-- (usa attendance.guard_append_only).
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS attendance.labor_record_exports (
  id                  BIGSERIAL PRIMARY KEY,
  folio               TEXT NOT NULL UNIQUE,
  employer_id         BIGINT NOT NULL REFERENCES attendance.employers(id),
  employer_name       TEXT NOT NULL,
  period_from         DATE NOT NULL,
  period_to           DATE NOT NULL,
  branch_id           BIGINT NULL REFERENCES public.helpdesk_asset_units(id),
  employee_id         BIGINT NULL REFERENCES public.employees(id),
  people_count        INTEGER NOT NULL,
  day_count           INTEGER NOT NULL,
  -- Sello del contenido (va impreso en los tres archivos) y de las huellas.
  content_seal        TEXT NOT NULL,
  files_seal          TEXT NOT NULL,
  seal_key_id         TEXT NOT NULL,
  pdf_sha256          TEXT NOT NULL,
  csv_sha256          TEXT NOT NULL,
  json_sha256         TEXT NOT NULL,
  files_path          TEXT NOT NULL,
  created_by_user_id  UUID NOT NULL REFERENCES public.users(id),
  created_at          TIMESTAMPTZ NOT NULL,
  CONSTRAINT ck_attendance_labor_record_period CHECK (period_to >= period_from)
);
CREATE INDEX IF NOT EXISTS ix_attendance_labor_record_created ON attendance.labor_record_exports (created_at DESC);

DROP TRIGGER IF EXISTS trg_attendance_labor_record_guard ON attendance.labor_record_exports;
CREATE TRIGGER trg_attendance_labor_record_guard
  BEFORE UPDATE OR DELETE ON attendance.labor_record_exports
  FOR EACH ROW EXECUTE PROCEDURE attendance.guard_append_only();

DO $$
DECLARE
  new_id BIGINT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.permissions WHERE UPPER(code) = 'ATTENDANCE.LABOR_RECORD.EXPORT') THEN
    INSERT INTO public.permissions (code, module_id, resource, action, description)
    SELECT 'ATTENDANCE.LABOR_RECORD.EXPORT', m.id, 'LABOR_RECORD', 'EXPORT',
           'Ver «Registro de jornada»: generar, descargar y verificar el documento para la autoridad (incluye CURP)'
      FROM public.modules m WHERE UPPER(m.code) = 'ATTENDANCE'
    RETURNING id INTO STRICT new_id;

    INSERT INTO public.role_permissions (role_id, permission_id)
    SELECT DISTINCT rp.role_id, new_id
      FROM public.role_permissions rp
      JOIN public.permissions p ON p.id = rp.permission_id
     WHERE UPPER(p.code) = 'ATTENDANCE.IDENTITY.MANAGE'
    ON CONFLICT (role_id, permission_id) DO NOTHING;
  END IF;
END $$;

COMMIT;
