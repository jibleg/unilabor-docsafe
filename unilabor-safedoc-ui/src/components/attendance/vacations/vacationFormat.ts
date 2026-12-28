import type { DefaultWorkdays, GridDay, MarkKind, VacationKind, VacationStatus } from '../../../types/vacations';

// Etiquetas, colores y utilidades puras de la gestion de vacaciones.

export const KIND_LABELS: Record<VacationKind, string> = {
  request: 'Solicitud',
  privileged_change: 'Cambio con privilegio',
  force_majeure: 'Fuerza mayor',
  authority_move: 'Movimiento por autoridad',
  direct_assignment: 'Asignación directa',
  collective: 'Días colectivos',
};

export const STATUS_LABELS: Record<VacationStatus, string> = {
  submitted: 'En análisis',
  approved: 'Aprobada',
  partially_approved: 'Aprobada parcial',
  rejected: 'No aprobada',
  cancelled: 'Retirada',
  applied: 'Aplicada por RH',
};

export const STATUS_CLASSES: Record<VacationStatus, string> = {
  submitted: 'bg-amber-100 text-amber-800',
  approved: 'bg-emerald-100 text-emerald-800',
  partially_approved: 'bg-sky-100 text-sky-800',
  rejected: 'bg-rose-100 text-rose-800',
  cancelled: 'bg-slate-100 text-slate-600',
  applied: 'bg-indigo-100 text-indigo-800',
};

type StatusOwner = { status: VacationStatus; partially_resolved?: boolean };
const partlyOpen = (item: StatusOwner): boolean => item.status === 'submitted' && Boolean(item.partially_resolved);

/** Etiqueta del estado; una solicitud abierta con dias ya resueltos se distingue de una sin tocar. */
export const statusLabel = (item: StatusOwner): string => (partlyOpen(item) ? 'Parcial · en proceso' : STATUS_LABELS[item.status]);
export const statusClass = (item: StatusOwner): string => (partlyOpen(item) ? 'bg-sky-100 text-sky-800' : STATUS_CLASSES[item.status]);

export const MARK_LABELS: Record<MarkKind, string> = {
  collective: 'Colectivo (vacación obligatoria)',
  blocked: 'Bloqueado',
  position_blocked: 'Bloqueado por puesto',
  evaluation: 'Evaluación externa',
  dg_blocked: 'Bloqueo de Dirección General',
};

export const WINDOW_LABELS = { draft: 'Sin abrir', open: 'Abierta', closed: 'Cerrada' } as const;

/** Subventana en que llego una solicitud (define su prioridad). */
export const TIER_LABELS: Record<1 | 2 | 3, string> = {
  1: '1.ª subventana (antigüedad)',
  2: '2.ª subventana (fecha de solicitud)',
  3: 'Fuera de ventana',
};

/** Texto de las subventanas de un semestre: «del 01/12 al 07/12 · 2.ª del 08/12 al 15/12». */
export const windowRangeText = (semester: {
  window_opens_on: string | null;
  window_closes_on: string | null;
  window2_opens_on: string | null;
  window2_closes_on: string | null;
}): string => {
  if (!semester.window_opens_on) return '';
  const first = `1.ª del ${fmtDate(semester.window_opens_on)} al ${fmtDate(semester.window_closes_on)}`;
  return semester.window2_opens_on ? `${first} · 2.ª del ${fmtDate(semester.window2_opens_on)} al ${fmtDate(semester.window2_closes_on)}` : first;
};

export type DayTone = 'holiday' | 'dg' | 'collective' | 'position' | 'blocked' | null;

/** Color del dia segun el REH-REG-014 (amarillo, azul, rojo, gris). */
export const toneOf = (day: GridDay): DayTone => {
  if (day.holiday) return 'holiday';
  if (day.marks.some((mark) => mark.kind === 'dg_blocked')) return 'dg';
  if (day.marks.some((mark) => mark.kind === 'collective')) return 'collective';
  if (day.marks.some((mark) => mark.kind === 'position_blocked')) return 'position';
  if (day.adjacent || day.marks.some((mark) => mark.kind === 'blocked' || mark.kind === 'evaluation')) return 'blocked';
  return null;
};

export const TONE_CLASSES: Record<Exclude<DayTone, null>, string> = {
  holiday: 'bg-amber-100',
  dg: 'bg-violet-300',
  collective: 'bg-sky-200',
  position: 'bg-rose-200',
  blocked: 'bg-slate-200',
};

export const TONE_LEGEND: Array<[Exclude<DayTone, null>, string]> = [
  ['holiday', 'Descanso por Ley'],
  ['collective', 'Vacación obligatoria (colectiva)'],
  ['blocked', 'No vacacional'],
  ['position', 'No vacacional por puesto'],
  ['dg', 'Bloqueo de Dirección General'],
];

/** Dia que ya llego al limite de colaboradores de vacaciones. */
export const fullDayMessage = (max: number): string => `Este día ya alcanzó el límite de ${max} ${max === 1 ? 'colaborador' : 'colaboradores'} de vacaciones.`;

/** Dia que llega al limite solo contando las solicitudes por resolver: se puede pedir. */
export const requestedDayMessage = (max: number): string => `Con las solicitudes por resolver, este día llega al límite de ${max} ${max === 1 ? 'colaborador' : 'colaboradores'}.`;

/** Por que no se elige un festivo. */
export const holidayMessage = (name: string): string => `${name}: es descanso obligatorio por ley, no necesitas pedirlo.`;

/** Por que un toque en un dia colectivo ya registrado no hace nada. */
export const COLLECTIVE_DAY_MESSAGE = 'Es un día colectivo (el laboratorio no abre): no se puede quitar ni mover desde aquí.';

/** El dia esta bloqueado por instruccion del Director General. */
export const isDgBlocked = (day: GridDay): boolean => day.marks.some((mark) => mark.kind === 'dg_blocked');

/** Descripcion corta del dia para el tooltip. */
export const dayTooltip = (day: GridDay): string =>
  [day.holiday ? `Festivo: ${day.holiday}` : null, day.adjacent ? `Junto a festivo: ${day.adjacent}` : null, ...day.marks.map((mark) => mark.label)]
    .filter(Boolean)
    .join(' · ');

/** Colores de los meses del semestre en el calendario de RH (validados: se distinguen entre si, tambien con daltonismo). */
export const MONTH_COLORS = ['#1e73b4', '#c2410c', '#0b8a5a', '#7c3aed', '#a16207', '#be185d'] as const;

export const MONTH_NAMES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export const fmtDate = (date: string | null | undefined): string => (date ? date.slice(0, 10).split('-').reverse().join('/') : '—');

/** Años cumplidos de antigüedad a la fecha `today` ('YYYY-MM-DD'); null sin fecha de ingreso. */
export const seniorityYears = (hireDate: string | null | undefined, today: string): number | null => {
  if (!hireDate) return null;
  const years = Number(today.slice(0, 4)) - Number(hireDate.slice(0, 4)) - (today.slice(5, 10) < hireDate.slice(5, 10) ? 1 : 0);
  return Math.max(0, years);
};

export const seniorityText = (hireDate: string | null | undefined, today: string): string => {
  const years = seniorityYears(hireDate, today);
  if (years === null) return 'Sin fecha de ingreso';
  return years === 0 ? 'menos de 1 año' : `${years} ${years === 1 ? 'año' : 'años'}`;
};

/** Mayor antigüedad primero (ingreso más antiguo); sin fecha de ingreso al final. */
export const bySeniority = <T extends { hire_date: string | null; full_name: string }>(a: T, b: T): number =>
  (a.hire_date ?? '9999').localeCompare(b.hire_date ?? '9999') || a.full_name.localeCompare(b.full_name, 'es');

/** Rangos legibles de una lista de fechas: "12/04/2027 al 14/04/2027, 19/04/2027". */
export const describeDates = (dates: string[]): string => {
  const sorted = [...new Set(dates)].sort();
  const ranges: Array<[string, string]> = [];
  for (const date of sorted) {
    const last = ranges[ranges.length - 1];
    const next = last ? new Date(`${last[1]}T00:00:00Z`) : null;
    if (next) next.setUTCDate(next.getUTCDate() + 1);
    if (last && next && next.toISOString().slice(0, 10) === date) last[1] = date;
    else ranges.push([date, date]);
  }
  return ranges.map(([start, end]) => (start === end ? fmtDate(start) : `${fmtDate(start)} al ${fmtDate(end)}`)).join(', ');
};

/** Dias del semestre agrupados por mes ('YYYY-MM'). */
export const groupByMonth = (days: GridDay[]): Array<{ month: string; days: GridDay[] }> => {
  const map = new Map<string, GridDay[]>();
  days.forEach((day) => map.set(day.date.slice(0, 7), [...(map.get(day.date.slice(0, 7)) ?? []), day]));
  return [...map.entries()].map(([month, list]) => ({ month, days: list }));
};

/** Columna del dia en una semana que empieza en domingo (0..6). */
export const weekColumn = (date: string): number => new Date(`${date}T12:00:00Z`).getUTCDay();

export const toggleInSet = (set: Set<string>, value: string): Set<string> => {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
};

/** Supuesto de dias laborables para quien no tiene turno, en texto: «lunes a sábado». */
export const defaultWorkdaysText = (value: DefaultWorkdays | null | undefined): string =>
  value === 'mon_fri' ? 'lunes a viernes' : 'lunes a sábado';

/** Leyenda del dia que tambien pidio (o ya tiene) alguien del mismo puesto principal. */
export const sameRoleText = (count: number): string =>
  count === 1 ? 'Otro colaborador ya solicitó ese día' : `Otros ${count} colaboradores ya solicitaron ese día`;
