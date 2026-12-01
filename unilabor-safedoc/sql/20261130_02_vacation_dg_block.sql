-- =============================================================================
-- Vacaciones: bloqueo de Direccion General.
--
-- El Director General (autoridad maxima) indica a RH que dias de la semana o
-- del mes quedan bloqueados. Ningun colaborador puede solicitarlos (ni con
-- privilegio); solo RH o el DG los autorizan directamente (asignacion directa
-- o movimiento por autoridad). Nuevo tipo 'dg_blocked' en el catalogo de dias
-- del REH-REG-014.
--
-- Aditiva e idempotente. Compatible con PostgreSQL 10.
-- =============================================================================
BEGIN;

ALTER TABLE attendance.vacation_calendar_days DROP CONSTRAINT IF EXISTS vacation_calendar_days_kind_check;
ALTER TABLE attendance.vacation_calendar_days
  ADD CONSTRAINT vacation_calendar_days_kind_check
  CHECK (kind IN ('collective', 'blocked', 'position_blocked', 'evaluation', 'dg_blocked'));

COMMIT;
