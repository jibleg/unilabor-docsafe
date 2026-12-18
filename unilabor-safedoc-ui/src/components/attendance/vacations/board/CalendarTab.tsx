import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getCalendar, listPositionKeys } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { SearchableSelect } from '../../../SearchableSelect';
import type { SemesterCalendarView } from '../../../../types/vacations';
import { notifyError } from '../../../../utils/notify';
import { cardClass } from '../../employees/ui';
import { MONTH_COLORS, MONTH_NAMES, groupByMonth } from '../vacationFormat';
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
  const periodPeople = useMemo(() => {
    const ids = new Set<number>();
    Object.values(view?.people ?? {}).forEach((list) => list.filter((person) => person.status !== 'collective').forEach((person) => ids.add(person.employee_id)));
    return ids.size;
  }, [view]);
  const peopleByMonth = useMemo(() => {
    const result: Record<string, number> = {};
    for (const { month: key } of months) {
      const ids = new Set<number>();
      Object.entries(view?.people ?? {})
        .filter(([date]) => date.startsWith(key))
        .forEach(([, list]) => list.filter((person) => person.status !== 'collective').forEach((person) => ids.add(person.employee_id)));
      result[key] = ids.size;
    }
    return result;
  }, [months, view]);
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
          <div className="w-72">
            <SearchableSelect value={position} options={positions} onChange={setPosition} placeholder="Todos los puestos" emptyLabel="Todos los puestos" />
          </div>
          {loading ? <Loader2 size={16} className="animate-spin text-[var(--unilabor-neutral)]" aria-hidden="true" /> : null}
          <span className="text-[11px] text-[var(--unilabor-neutral)]">Verde: autorizadas. Ámbar: pendientes de autorizar. Punto rojo: un puesto rebasa su cupo.</span>
        </div>
        {view && showAll ? (
          <SemesterOverview
            months={months}
            people={view.people}
            overQuota={overQuota}
            focused={focused}
            onDayClick={(date) => setFocused(date)}
            onOpenMonth={(value) => setMonth(value)}
          />
        ) : null}
        {view && shownMonth && !showAll ? (
          <MonthCalendar
            days={months[monthIndex]?.days ?? []}
            people={view.people}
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
