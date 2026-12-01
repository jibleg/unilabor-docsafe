-- =============================================================================
-- Vacaciones: dias colectivos que descuentan o no descuentan vacaciones.
--
-- Decision del Director General (01-dic-2026): el 24 y el 31 de diciembre se
-- otorgan como descanso SIN descontar vacaciones. Queda configurable por dia
-- en el catalogo, por si en anios posteriores cambia de criterio:
--   * no otorgarlos          -> no capturarlos (o retirarlos) del catalogo
--   * otorgarlos sin descontar -> dia colectivo con deducts_vacation = FALSE
--   * otorgarlos descontando  -> dia colectivo con deducts_vacation = TRUE
--
-- Al aplicar los dias colectivos de un semestre, los que no descuentan se
-- registran como "Descanso concedido" para todos (aunque ya tengan derecho).
-- Aditiva e idempotente. Compatible con PostgreSQL 10.
-- =============================================================================
BEGIN;

ALTER TABLE attendance.vacation_calendar_days
  ADD COLUMN IF NOT EXISTS deducts_vacation BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN attendance.vacation_calendar_days.deducts_vacation IS
  'Solo dias colectivos: TRUE = se registran como vacaciones (descuentan); FALSE = descanso concedido por la Direccion General (no descuentan).';

-- 24 y 31 de diciembre de 2027: otorgados por el DG sin descontar. Solo si
-- los dias colectivos de ese semestre aun no se aplicaron (no reescribe
-- vacaciones ya registradas).
UPDATE attendance.vacation_calendar_days d
   SET deducts_vacation = FALSE, updated_at = NOW()
 WHERE d.kind = 'collective' AND d.is_active AND d.deducts_vacation
   AND d.day_date IN ('2027-12-24'::date, '2027-12-31'::date)
   AND NOT EXISTS (
     SELECT 1 FROM attendance.vacation_semesters s
      WHERE d.day_date BETWEEN s.start_date AND s.end_date AND s.collective_applied_at IS NOT NULL);

COMMIT;
