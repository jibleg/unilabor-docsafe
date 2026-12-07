-- =============================================================================
-- Vacaciones: libre del semestre fijado por RH e importacion desde Excel.
--
-- Decision de RH (07-dic-2026): para 2027 manda el Excel de RH
-- (Vacaciones-UNILABOR-Corregido.xlsx). Cada colaborador tiene, por semestre,
-- los dias que puede elegir (ya con Semana Santa descontada), aunque no
-- coincidan con la tabla de ley ni con el reparto mitad y mitad.
--
-- fixed_free_days guarda ese libre. Mientras tenga valor:
--   * el cupo efectivo del semestre = fixed_free_days + los dias colectivos que
--     le descuentan (aplicados o no), asi el «Libre» siempre da lo del Excel;
--   * «Calcular vacaciones» sigue calculando derecho y antiguedad de ley, pero
--     ya no cambia el libre ni la elegibilidad (puede solicitar si tiene > 0).
-- Los ajustes y los dias movidos de RH se suman encima, igual que antes.
-- NULL = el cupo se calcula como siempre.
--
-- vacation_imports guarda cada importacion del Excel hecha desde el asistente
-- de /attendance/vacations (archivo, año, totales, quien y cuando, criterios
-- especiales y filas excluidas). Cada cupo fijado apunta a su importacion.
-- Aditiva e idempotente. Compatible con PostgreSQL 10.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS attendance.vacation_imports (
  id                   BIGSERIAL PRIMARY KEY,
  year                 SMALLINT NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  file_name            TEXT NOT NULL,
  imported_rows        INT NOT NULL CHECK (imported_rows >= 0),
  total_h1             NUMERIC(7,1) NOT NULL,
  total_h2             NUMERIC(7,1) NOT NULL,
  -- Criterios especiales, filas excluidas y observaciones aceptadas.
  details              JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vacation_imports_year ON attendance.vacation_imports (year, created_at DESC);
COMMENT ON TABLE attendance.vacation_imports IS
  'Importaciones del Excel de vacaciones por año (asistente de RH). Nunca se borran.';

ALTER TABLE attendance.vacation_allotments
  ADD COLUMN IF NOT EXISTS fixed_free_days    NUMERIC(5,1) NULL,
  ADD COLUMN IF NOT EXISTS fixed_reason       TEXT NULL,
  ADD COLUMN IF NOT EXISTS fixed_at           TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS fixed_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fixed_import_id    BIGINT NULL REFERENCES attendance.vacation_imports(id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_vacation_allotments_fixed_free_days') THEN
    ALTER TABLE attendance.vacation_allotments
      ADD CONSTRAINT ck_vacation_allotments_fixed_free_days CHECK (fixed_free_days IS NULL OR fixed_free_days >= 0);
  END IF;
END $$;

COMMENT ON COLUMN attendance.vacation_allotments.fixed_free_days IS
  'Libre del semestre fijado por RH (ya sin dias colectivos). Cupo efectivo = este valor + colectivos que descuentan. NULL = calculo normal.';

COMMIT;
