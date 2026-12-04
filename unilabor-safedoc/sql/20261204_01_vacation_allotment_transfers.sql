-- =============================================================================
-- Vacaciones: mover dias de cupo entre los dos semestres del mismo año.
--
-- Decision de RH (04-dic-2026): por razones operativas RH mueve dias del cupo
-- de un semestre al otro (y viceversa) dentro del mismo año, sin tope, solo
-- entre semestres que aun no terminan. Es atribucion de RH previa a publicar el
-- calendario: no se avisa al colaborador.
--
-- Cada movimiento es un registro propio con su motivo y quien lo hizo. Nada se
-- borra: un movimiento se cancela (cancelled_at) con su motivo. El cupo
-- efectivo de cada semestre suma lo que entra y resta lo que sale (se calcula
-- al vuelo en loadAllotmentStatus); el total del año no cambia.
-- Aditiva e idempotente. Compatible con PostgreSQL 10.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS attendance.vacation_allotment_transfers (
  id                   BIGSERIAL PRIMARY KEY,
  employee_id          BIGINT NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  year                 SMALLINT NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  from_semester_id     BIGINT NOT NULL REFERENCES attendance.vacation_semesters(id),
  to_semester_id       BIGINT NOT NULL REFERENCES attendance.vacation_semesters(id),
  days                 NUMERIC(5,1) NOT NULL CHECK (days > 0),
  reason               TEXT NOT NULL,
  created_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cancelled_at         TIMESTAMPTZ NULL,
  cancelled_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  cancel_reason        TEXT NULL,
  CONSTRAINT ck_vacation_allotment_transfers_semesters CHECK (from_semester_id <> to_semester_id)
);
CREATE INDEX IF NOT EXISTS idx_vacation_allotment_transfers_employee
  ON attendance.vacation_allotment_transfers (employee_id, year);

COMMENT ON TABLE attendance.vacation_allotment_transfers IS
  'Dias de cupo que RH mueve entre los dos semestres del mismo año (sin tope). Se cancelan, nunca se borran.';

COMMIT;
