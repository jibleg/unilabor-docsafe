-- =============================================================================
-- Vacaciones: puesto principal, subventanas de solicitud y arranque por año.
--
--   * employees.primary_position_id  puesto principal del colaborador (uno, del
--     catalogo rh_positions). La regla de vacaciones "dos colaboradores del
--     mismo puesto no pueden coincidir" se aplica sobre este puesto y a nivel
--     global (todas las sucursales). Las asignaciones de rh_employee_positions
--     son puestos autorizados/capacitados (varios por persona) y no sirven para
--     la regla. Se precarga a quien tiene exactamente un puesto activo.
--   * vacation_semesters.window2_*   2.a subventana de solicitud (prioridad por
--     fecha de solicitud); la 1.a (window_opens_on / window_closes_on) da
--     prioridad por antiguedad.
--   * vacation_requests.window_tier  subventana en que se envio (1 o 2; NULL =
--     extemporanea o tramite que no compite).
--
-- Aditiva e idempotente. Compatible con PostgreSQL 10.
-- =============================================================================
BEGIN;

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS primary_position_id BIGINT NULL REFERENCES public.rh_positions(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_employees_primary_position ON public.employees(primary_position_id);

UPDATE public.employees e
   SET primary_position_id = x.position_id
  FROM (
    SELECT employee_id, MIN(position_id) AS position_id
      FROM public.rh_employee_positions
     WHERE is_active
     GROUP BY employee_id
    HAVING COUNT(*) = 1
  ) x
 WHERE x.employee_id = e.id AND e.primary_position_id IS NULL;

ALTER TABLE attendance.vacation_semesters
  ADD COLUMN IF NOT EXISTS window2_opens_on DATE NULL,
  ADD COLUMN IF NOT EXISTS window2_closes_on DATE NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vacation_semesters_window2') THEN
    ALTER TABLE attendance.vacation_semesters
      ADD CONSTRAINT chk_vacation_semesters_window2 CHECK (
        (window2_opens_on IS NULL AND window2_closes_on IS NULL)
        OR (window2_opens_on IS NOT NULL AND window2_closes_on IS NOT NULL AND window2_closes_on >= window2_opens_on));
  END IF;
END $$;

ALTER TABLE attendance.vacation_requests
  ADD COLUMN IF NOT EXISTS window_tier SMALLINT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vacation_requests_window_tier') THEN
    ALTER TABLE attendance.vacation_requests
      ADD CONSTRAINT chk_vacation_requests_window_tier CHECK (window_tier IS NULL OR window_tier IN (1, 2));
  END IF;
END $$;

-- Las solicitudes enviadas a tiempo antes de las subventanas cuentan como 1.a subventana.
UPDATE attendance.vacation_requests
   SET window_tier = 1
 WHERE window_tier IS NULL AND kind = 'request' AND NOT is_extemporaneous;

COMMIT;
