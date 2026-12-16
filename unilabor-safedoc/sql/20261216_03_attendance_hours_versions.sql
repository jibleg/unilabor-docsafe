-- =============================================================================
-- Registro electronico de la jornada, Fase 2: jornada completa y trazable.
--   * daily_results: horas ordinarias, excedente sin autorizar y descanso.
--   * shifts.break_mode: descanso fijo o tomado de las checadas de descanso.
--   * employee_overtime_rules: regla de horas extra por colaborador con vigencia
--     (la regla global vive en attendance.settings y su historial en setting_changes).
--   * daily_result_versions: cada resultado que cambia deja una version. Solo
--     insercion, protegida por trigger. Los resultados actuales quedan como v1.
-- Aditiva e idempotente. Va ANTES del backend nuevo.
-- =============================================================================
BEGIN;

ALTER TABLE attendance.shifts ADD COLUMN IF NOT EXISTS break_mode TEXT NOT NULL DEFAULT 'fixed';
ALTER TABLE attendance.shifts DROP CONSTRAINT IF EXISTS ck_attendance_shifts_break_mode;
ALTER TABLE attendance.shifts ADD CONSTRAINT ck_attendance_shifts_break_mode CHECK (break_mode IN ('fixed', 'punches'));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'attendance' AND table_name = 'daily_results' AND column_name = 'ordinary_hours') THEN
    ALTER TABLE attendance.daily_results ADD COLUMN ordinary_hours NUMERIC(5,2) NULL;
    ALTER TABLE attendance.daily_results ADD COLUMN unauthorized_hours NUMERIC(5,2) NOT NULL DEFAULT 0;
    ALTER TABLE attendance.daily_results ADD COLUMN break_minutes SMALLINT NULL;
    UPDATE attendance.daily_results SET ordinary_hours = GREATEST(0, worked_hours - overtime_hours) WHERE worked_hours IS NOT NULL;
  END IF;
END $$;

-- 'global' devuelve al colaborador a la regla global desde esa fecha.
CREATE TABLE IF NOT EXISTS attendance.employee_overtime_rules (
  id                  BIGSERIAL PRIMARY KEY,
  employee_id         BIGINT NOT NULL REFERENCES public.employees(id),
  overtime_rule       TEXT NOT NULL CHECK (overtime_rule IN ('global', 'authorized', 'automatic')),
  start_date          DATE NOT NULL,
  created_by_user_id  UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_attendance_overtime_rules_employee
  ON attendance.employee_overtime_rules (employee_id, start_date DESC, id DESC);

CREATE TABLE IF NOT EXISTS attendance.daily_result_versions (
  id                  BIGSERIAL PRIMARY KEY,
  employee_id         BIGINT NOT NULL REFERENCES public.employees(id),
  work_date           DATE NOT NULL,
  version             INTEGER NOT NULL CHECK (version > 0),
  snapshot            JSONB NOT NULL,
  -- Que proceso lo cambio: nightly, manual, punch, incident, schedule, holiday, baseline, system.
  cause               TEXT NOT NULL,
  note                TEXT NULL,
  created_by_user_id  UUID NULL REFERENCES public.users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ux_attendance_daily_result_versions UNIQUE (employee_id, work_date, version)
);

-- Lo que define un resultado; sin datos tecnicos del calculo.
CREATE OR REPLACE FUNCTION attendance.daily_result_snapshot(d attendance.daily_results)
RETURNS JSONB AS $$
  SELECT jsonb_build_object(
    'day_result', d.day_result,
    'reason', d.calculation_detail->>'reason',
    'expected_start', to_char(d.expected_start_time, 'HH24:MI'),
    'expected_end', to_char(d.expected_end_time, 'HH24:MI'),
    'clock_in_at', to_char(d.clock_in_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'clock_out_at', to_char(d.clock_out_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'late_minutes', d.late_minutes,
    'early_departure_minutes', d.early_departure_minutes,
    'worked_hours', d.worked_hours,
    'ordinary_hours', d.ordinary_hours,
    'overtime_hours', d.overtime_hours,
    'unauthorized_hours', d.unauthorized_hours,
    'break_minutes', d.break_minutes,
    'incident_id', d.incident_id,
    'late_accumulation', d.is_late_accumulation_absence,
    'pending_review', d.has_pending_review);
$$ LANGUAGE sql STABLE;

INSERT INTO attendance.daily_result_versions (employee_id, work_date, version, snapshot, cause, created_at)
SELECT d.employee_id, d.work_date, 1, attendance.daily_result_snapshot(d), 'baseline', d.calculated_at
  FROM attendance.daily_results d
ON CONFLICT (employee_id, work_date, version) DO NOTHING;

CREATE OR REPLACE FUNCTION attendance.guard_append_only()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'attendance.%: es evidencia, solo admite insercion (id=%)', TG_TABLE_NAME, OLD.id;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_attendance_daily_result_versions_guard ON attendance.daily_result_versions;
CREATE TRIGGER trg_attendance_daily_result_versions_guard
  BEFORE UPDATE OR DELETE ON attendance.daily_result_versions
  FOR EACH ROW EXECUTE PROCEDURE attendance.guard_append_only();

DROP TRIGGER IF EXISTS trg_attendance_overtime_rules_guard ON attendance.employee_overtime_rules;
CREATE TRIGGER trg_attendance_overtime_rules_guard
  BEFORE DELETE ON attendance.employee_overtime_rules
  FOR EACH ROW EXECUTE PROCEDURE attendance.guard_append_only();

COMMIT;
