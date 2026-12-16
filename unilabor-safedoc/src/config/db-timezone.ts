/**
 * La BD de produccion (PostgreSQL 10.9 en Windows) trae reglas de zona horaria anteriores a 2022: todavia aplica el
 * horario de verano que Mexico elimino y suma una hora de abril a octubre. Node si esta al dia. Por eso las fechas
 * que calcula PostgreSQL usan un desfase fijo, que no depende de la version de esas reglas.
 *
 * Ojo con el signo: en los nombres Etc/GMT de POSIX, "+6" significa UTC-6.
 */
export const DB_SESSION_TIMEZONE = 'Etc/GMT+6';

const FIXED_CENTRAL_ZONES = new Set(['America/Mexico_City', 'America/Monterrey', 'America/Merida']);

/** Zona que se puede pasar a `AT TIME ZONE` en SQL. Las que no son del centro de Mexico quedan igual. */
export const sqlTimeZone = (timeZone: string): string =>
  FIXED_CENTRAL_ZONES.has(timeZone) ? DB_SESSION_TIMEZONE : timeZone;
