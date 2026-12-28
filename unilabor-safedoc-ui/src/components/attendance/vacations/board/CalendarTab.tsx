import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { getCalendar, listPositionKeys } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { SearchableSelect } from '../../../SearchableSelect';
import type { SemesterCalendarView } from '../../../../types/vacations';
import { notifyError } from '../../../../utils/notify';
import { cardClass, inputClass } from '../../employees/ui';
import { MONTH_COLORS, MONTH_NAMES, groupByMonth } from '../vacationFormat';
import { filterPeopleByName } from './calendarSearch';
import { DayRequestsPanel } from './DayRequestsPanel';
import { MonthButtonGroup, MonthCalendar } from './MonthCalendar';
import { SemesterOverview } from './SemesterOverview';

interface CalendarTabProps {
  semesterId: number;
  branchId: string;
  reloadKey: number;
  /** Hoy ('YYYY-MM-DD'), para los años de antigüedad. */
  today: string;
  canManage: boolean;
  onOpenEmployee: (employeeId: number) => void;
  onOpenRequest: (requestId: number) => void;
  onChanged: () => void;
}

/**
 * REH-REG-014 vivo por mes: botones de colores con los meses del semestre y el
 * mes elegido completo (colores del catalogo, festivos, quien sale cada dia).
 */
export const CalendarTab = ({ semesterId, branchId, reloadKey, today, canManage, onOpenEmployee, onOpenRequest, onChanged }: CalendarTabProps) => {
  const [view, setView] = useState<SemesterCalendarView | null>(null);
  const [positions, setPositions] = useState<Array<{ value: string; label: string; hint?: string }>>([]);
  const [position, setPosition] = useState('');
  const [search, setSearch] = useState('');
  const [focused, setFocused] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [month, setMonth] = useState<string | null>(null);
  const [scope, setScope] = useState(semesterId);
  // Al cambiar de semestre se vuelve al mes por defecto (ajuste durante el render).
  if (scope !== semesterId) {
    setScope(semesterId);
    setMonth(null);
    setFocused(null);
  }

  useEffect(() => {
    void listPositionKeys()
      .then((list) => setPositions(list.map((item) => ({ value: item.key, label: item.label, hint: `${item.employees} persona(s)` }))))
      .catch(() => setPositions([]));
  }, []);

  useEffect(() => {
    let active = true;
    const handle = window.setTimeout(() => {
      if (!active) return;
      setLoading(true);
      void getCalendar(semesterId, branchId, position)
        .then((data) => active && setView(data))
        .catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo cargar el calendario.')))
        .finally(() => active && setLoading(false));
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [semesterId, branchId, position, reloadKey]);

  const overQuota = useMemo(() => new Set(Object.keys(view?.over_quota ?? {})), [view]);
  const months = useMemo(() => groupByMonth(view?.days ?? []), [view]);
  // La busqueda filtra celdas y conteos; el panel del dia sigue mostrando a todos.
  const shownPeople = useMemo(() => filterPeopleByName(view?.people ?? {}, search), [view, search]);
  const periodPeople = useMemo(() => {
    const ids = new Set<number>();
    Object.values(shownPeople).forEach((list) => list.filter((person) => person.status !== 'collective').forEach((person) => ids.add(person.employee_id)));
    return ids.size;
  }, [shownPeople]);
  const peopleByMonth = useMemo(() => {
    const result: Record<string, number> = {};
    for (const { month: key } of months) {
      const ids = new Set<number>();
      Object.entries(shownPeople)
        .filter(([date]) => date.startsWith(key))
        .forEach(([, list]) => list.filter((person) => person.status !== 'collective').forEach((person) => ids.add(person.employee_id)));
      result[key] = ids.size;
    }
    return result;
  }, [months, shownPeople]);
  // Mes por defecto: el actual si cae en el semestre; si no, el primero.
  const thisMonth = new Date().toISOString().slice(0, 7);
  const shownMonth = month ?? months.find((item) => item.month === thisMonth)?.month ?? months[0]?.month ?? null;
  const showAll = shownMonth === 'all';
  const monthIndex = months.findIndex((item) => item.month === shownMonth);
  const accent = showAll ? '#00416a' : MONTH_COLORS[Math.max(0, monthIndex) % MONTH_COLORS.length]!;
  const monthTitle = (key: string) => `${MONTH_NAMES[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
  const title = showAll
    ? months.length
      ? `${MONTH_NAMES[Number(months[0]!.month.slice(5, 7)) - 1]} – ${monthTitle(months[months.length - 1]!.month)}`
      : ''
    : shownMonth
      ? monthTitle(shownMonth)
      : '';
  const day = view?.days.find((item) => item.date === focused) ?? null;
  const people = focused ? view?.people[focused] ?? [] : [];

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[1fr_360px]">
      <div className={cardClass}>
        {shownMonth ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <MonthButtonGroup
              months={months.map((item) => item.month)}
              value={shownMonth}
              peopleByMonth={peopleByMonth}
              periodPeople={periodPeople}
              onChange={(value) => {
                setMonth(value);
                setFocused(null);
              }}
            />
            <h2 className="text-lg font-bold" style={{ color: accent }}>
              {title}
            </h2>
          </div>
        ) : null}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative w-72">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--unilabor-neutral)]" aria-hidden="true" />
            <input
              className={`${inputClass} h-[42px] pl-9 pr-9`}
              placeholder="Buscar colaborador…"
              aria-label="Buscar colaborador por nombre"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--unilabor-neutral)] transition hover:bg-slate-100"
              >
                <X size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <div className="w-72">
            <SearchableSelect value={position} options={positions} onChange={setPosition} placeholder="Todos los puestos" emptyLabel="Todos los puestos" />
          </div>
          {loading ? <Loader2 size={16} className="animate-spin text-[var(--unilabor-neutral)]" aria-hidden="true" /> : null}
          <span className="text-[11px] text-[var(--unilabor-neutral)]">Verde: autorizadas. Ámbar: pendientes de autorizar. Punto rojo: un puesto rebasa su cupo.</span>
        </div>
        {view && search.trim() && Object.keys(shownPeople).length === 0 ? (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Nadie con ese nombre tiene vacaciones en este periodo.</p>
        ) : null}
        {view && showAll ? (
          <SemesterOverview
            months={months}
            people={shownPeople}
            overQuota={overQuota}
            focused={focused}
            onDayClick={(date) => setFocused(date)}
            onOpenMonth={(value) => setMonth(value)}
          />
        ) : null}
        {view && shownMonth && !showAll ? (
          <MonthCalendar
            days={months[monthIndex]?.days ?? []}
            people={shownPeople}
            overQuota={overQuota}
            focused={focused}
            accent={accent}
            onDayClick={(date) => setFocused(date)}
          />
        ) : null}
      </div>
      <DayRequestsPanel
        date={focused}
        day={day}
        people={people}
        overQuota={focused ? view?.over_quota[focused] ?? [] : []}
        today={today}
        canManage={canManage}
        onOpenEmployee={onOpenEmployee}
        onOpenRequest={onOpenRequest}
        onChanged={onChanged}
      />
    </div>
  );
};
