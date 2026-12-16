-- =============================================================================
-- Registro electronico de la jornada, Fase 6: contingencia.
--   * contingencies: captura de un dia en papel (corte de luz, falla del reloj)
--     con su motivo y la hoja firmada. Solo insercion.
--   * punches.source admite 'contingency' y apunta a su captura. La hora
--     original es punched_at; la de captura, received_at.
-- Aditiva e idempotente. Va ANTES del backend nuevo.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS attendance.contingencies (
  id                  BIGSERIAL PRIMARY KEY,
  branch_id           BIGINT NOT NULL REFERENCES public.helpdesk_asset_units(id),
  work_date           DATE NOT NULL,
  reason              TEXT NOT NULL CHECK (CHAR_LENGTH(BTRIM(reason)) >= 5),
  file_path           TEXT NOT NULL,
  original_file_name  TEXT NOT NULL,
  mime_type           TEXT NOT NULL,
  size_bytes          INTEGER NOT NULL,
  sha256              CHAR(64) NOT NULL,
  created_by_user_id  UUID NOT NULL REFERENCES public.users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_attendance_contingencies_day ON attendance.contingencies (work_date DESC, branch_id);

DROP TRIGGER IF EXISTS trg_attendance_contingencies_guard ON attendance.contingencies;
CREATE TRIGGER trg_attendance_contingencies_guard
  BEFORE UPDATE OR DELETE ON attendance.contingencies
  FOR EACH ROW EXECUTE PROCEDURE attendance.guard_append_only();

ALTER TABLE attendance.punches ADD COLUMN IF NOT EXISTS contingency_id BIGINT NULL;
-- Aparte: en versiones anteriores a PG 13, repetir ADD COLUMN ... REFERENCES duplica la llave.
ALTER TABLE attendance.punches DROP CONSTRAINT IF EXISTS punches_contingency_id_fkey;
ALTER TABLE attendance.punches ADD CONSTRAINT punches_contingency_id_fkey FOREIGN KEY (contingency_id) REFERENCES attendance.contingencies(id);
CREATE INDEX IF NOT EXISTS ix_attendance_punches_contingency ON attendance.punches (contingency_id) WHERE contingency_id IS NOT NULL;

ALTER TABLE attendance.punches DROP CONSTRAINT IF EXISTS punches_source_check;
ALTER TABLE attendance.punches ADD CONSTRAINT punches_source_check CHECK (source IN ('terminal', 'manual', 'contingency'));
ALTER TABLE attendance.punches DROP CONSTRAINT IF EXISTS ck_attendance_punches_manual_requires_justification;
ALTER TABLE attendance.punches ADD CONSTRAINT ck_attendance_punches_manual_requires_justification CHECK (
  source NOT IN ('manual', 'contingency')
  OR (CHAR_LENGTH(BTRIM(COALESCE(manual_justification, ''))) >= 5 AND registered_by_user_id IS NOT NULL));
ALTER TABLE attendance.punches DROP CONSTRAINT IF EXISTS ck_attendance_punches_contingency;
ALTER TABLE attendance.punches ADD CONSTRAINT ck_attendance_punches_contingency CHECK ((source = 'contingency') = (contingency_id IS NOT NULL));

-- La captura de origen tampoco cambia despues de registrar la checada.
CREATE OR REPLACE FUNCTION attendance.guard_punch_contingency() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'attendance.punches es evidencia inmutable: no cambia de contingencia (id=%)', OLD.id;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_attendance_punches_contingency ON attendance.punches;
CREATE TRIGGER trg_attendance_punches_contingency
  BEFORE UPDATE ON attendance.punches
  FOR EACH ROW WHEN (OLD.contingency_id IS DISTINCT FROM NEW.contingency_id)
  EXECUTE PROCEDURE attendance.guard_punch_contingency();

COMMIT;
