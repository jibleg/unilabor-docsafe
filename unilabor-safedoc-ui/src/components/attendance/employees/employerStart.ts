import { todayIso } from '../shared/format';

/** Arranque del registro de jornada en UNILABOR. */
const LABOR_RECORD_START = '2027-01-01';

/** Fecha sugerida para el patrón: el arranque del registro o, si ya pasó, hoy. */
export const suggestedEmployerStart = (): string => {
  const today = todayIso();
  return today > LABOR_RECORD_START ? today : LABOR_RECORD_START;
};
