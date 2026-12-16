import type { DayVersion } from '../../../api/service.api-attendance-days';
import { DAY_RESULT_LABEL } from '../shared/dayResult';
import { formatClock, formatTime } from '../shared/format';
import { reasonLabel } from './dayHelpers';

/** Presentación del historial de un resultado diario. */

const CAUSE_LABEL: Record<string, string> = {
  nightly: 'Cierre automático del día',
  manual: 'Recálculo manual',
  punch: 'Cambio en checadas',
  incident: 'Incidencia',
  schedule: 'Cambio de horario',
  holiday: 'Cambio de festivo',
  baseline: 'Resultado inicial',
  system: 'Proceso del sistema',
};

export const causeLabel = (cause: string): string => CAUSE_LABEL[cause] ?? cause;


const hours = (value: number | null): string => (value === null ? '—' : `${value} h`);
const minutes = (value: number | null): string => (value === null ? '—' : `${value} min`);
const yesNo = (value: boolean): string => (value ? 'Sí' : 'No');

const FIELDS: Array<{ label: string; read: (version: DayVersion) => string }> = [
  { label: 'Resultado', read: ({ snapshot }) => DAY_RESULT_LABEL[snapshot.day_result] ?? snapshot.day_result },
  { label: 'Motivo', read: ({ snapshot, incident_name }) => incident_name ?? (reasonLabel(snapshot.reason) || '—') },
  { label: 'Horario', read: ({ snapshot: s }) => (s.expected_start ? `${formatClock(s.expected_start)} – ${formatClock(s.expected_end)}` : '—') },
  { label: 'Entrada', read: ({ snapshot }) => formatTime(snapshot.clock_in_at) },
  { label: 'Salida', read: ({ snapshot }) => formatTime(snapshot.clock_out_at) },
  { label: 'Ordinarias', read: ({ snapshot }) => hours(snapshot.ordinary_hours) },
  { label: 'Extra', read: ({ snapshot }) => hours(snapshot.overtime_hours) },
  { label: 'Sin autorizar', read: ({ snapshot }) => hours(snapshot.unauthorized_hours) },
  { label: 'Descanso', read: ({ snapshot }) => minutes(snapshot.break_minutes) },
  { label: 'Retardo', read: ({ snapshot }) => minutes(snapshot.late_minutes) },
  { label: 'Salida anticipada', read: ({ snapshot }) => minutes(snapshot.early_departure_minutes) },
  { label: 'Falta por retardos', read: ({ snapshot }) => yesNo(snapshot.late_accumulation) },
  { label: 'Checada en revisión', read: ({ snapshot }) => yesNo(snapshot.pending_review) },
];

export interface VersionChange {
  label: string;
  before: string | null;
  after: string;
}

/** Lo que cambió respecto a la versión anterior; en la primera, sus datos principales. */
export const versionChanges = (version: DayVersion, previous: DayVersion | undefined): VersionChange[] => {
  if (!previous) {
    return FIELDS.slice(0, 8).map(({ label, read }) => ({ label, before: null, after: read(version) })).filter((item) => item.after !== '—' && item.after !== '0 h');
  }
  return FIELDS.map(({ label, read }) => ({ label, before: read(previous), after: read(version) })).filter((item) => item.before !== item.after);
};
