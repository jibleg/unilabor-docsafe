-- =============================================================================
-- Indicadores de desempeno analitico - Origen de media «no registrado».
--
-- Requiere 20261211_02. Para el historico importado del ANA-REG-053 (CIDE,
-- jun-nov 2026): Procedimientos Analiticos confirmo (11-dic-2026) que la media
-- es la del grupo par de Unity del mes, o el acumulado de 6 meses si el mes tuvo
-- menos de 100 datos, pero el Excel no registra cual aplico en cada caso.
-- PEER_UNRECORDED lo dice tal cual; la captura nueva no lo puede elegir.
-- 100 % aditivo e idempotente.
-- =============================================================================
BEGIN;

ALTER TABLE analytical.level_results DROP CONSTRAINT IF EXISTS level_results_mean_source_check;
ALTER TABLE analytical.level_results ADD CONSTRAINT level_results_mean_source_check
  CHECK (mean_source IN ('PEER_MONTH', 'PEER_CUMULATIVE', 'METHOD_MONTH', 'METHOD_CUMULATIVE', 'PEER_UNRECORDED'));

COMMIT;
