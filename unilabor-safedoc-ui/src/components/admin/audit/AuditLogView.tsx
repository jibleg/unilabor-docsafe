import { History, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getApiErrorMessage, listAuditActivity, listAuditPeople, listEmployees } from '../../../api/service';
import { activityDetail, activityModule, activityText, groupByDay, timeOf } from './auditModel';
import { moduleInfo, plural } from '../roles/rolesModel';
import { rGhostButton, rInput, rLabel } from '../roles/rolesStyles';
import { initialsOf } from '../users/usersModel';
import { moduleVisuals } from '../../brand/moduleVisuals';
import { DateField } from '../../DateField';
import { Pagination } from '../../Pagination';
import { qCard } from '../../quality/ui/qualityStyles';
import { SearchableSelect } from '../../SearchableSelect';
import type { AuditActivity, AuditPerson, Employee } from '../../../types/models';
import { todayIsoDate } from '../../../utils/dateInput';
import { notifyError } from '../../../utils/notify';

const PAGE_SIZES = [30, 50, 70];

interface Filters {
  /** Quién hizo el movimiento. */
  userId: string;
  /** A quién se refiere (solo RH). */
  employeeId: string;
  from: string;
  to: string;
  page: number;
  limit: number;
}

const todayFilters = (): Filters => ({ userId: '', employeeId: '', from: todayIsoDate(), to: todayIsoDate(), page: 1, limit: PAGE_SIZES[0]! });

interface Loaded {
  /** Filtros con los que se pidió: si ya no son los de la pantalla, la lista está por cambiar. */
  filters: Filters;
  logs: AuditActivity[];
  total: number;
  totalPages: number;
  failed: boolean;
}

/** Color de cada módulo en los controles: mismo fondo y borde en el dropdown y las fechas. */
const THEMES = {
  ADMIN: { tone: 'admin', input: rInput, button: rGhostButton, avatar: 'bg-indigo-50 text-indigo-900' },
  RH: {
    tone: 'rh',
    input: 'w-full rounded-xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-3 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition',
    button: 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-900 disabled:cursor-not-allowed disabled:opacity-50',
    avatar: 'bg-violet-50 text-violet-900',
  },
} as const;

interface Props {
  title: string;
  description: string;
  /** Limita la bitácora a un módulo y toma su color; sin él, todo SafeDoc. */
  module?: 'RH';
}

/** Bitácora: quién hizo qué y cuándo. Abre con el día de hoy. */
export const AuditLogView = ({ title, description, module }: Props) => {
  const theme = THEMES[module ?? 'ADMIN'];
  const accent = moduleVisuals[module ?? 'ADMIN'];
  const [filters, setFilters] = useState(todayFilters);
  const [people, setPeople] = useState<AuditPerson[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const loading = loaded?.filters !== filters;
  const today = todayIsoDate();
  const isDefault = !filters.userId && !filters.employeeId && filters.from === today && filters.to === today;

  // Cualquier cambio de filtro regresa a la primera página.
  const change = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, page: 1, ...patch }));

  useEffect(() => {
    listAuditPeople(module)
      .then(setPeople)
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudieron cargar los colaboradores')));
    if (module !== 'RH') return;
    // También las bajas: sus movimientos siguen en la bitácora.
    listEmployees({ includeInactive: true })
      .then(setEmployees)
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudieron cargar los expedientes')));
  }, [module]);

  useEffect(() => {
    let alive = true;
    listAuditActivity({ from: filters.from, to: filters.to, user_id: filters.userId || undefined, employee_id: Number(filters.employeeId) || undefined, module_code: module, page: filters.page, limit: filters.limit })
      .then(({ data, pagination }) => {
        if (alive) setLoaded({ filters, logs: data, total: pagination.total, totalPages: pagination.totalPages, failed: false });
      })
      .catch((error) => {
        if (!alive) return;
        setLoaded({ filters, logs: [], total: 0, totalPages: 1, failed: true });
        notifyError(getApiErrorMessage(error, 'No se pudo cargar la auditoría'));
      });
    return () => {
      alive = false;
    };
  }, [filters, module]);

  return (
    <div className="space-y-5">
      <header className="flex items-start gap-3.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white" style={{ background: accent.to }} aria-hidden>
          <History size={21} strokeWidth={1.8} />
        </span>
        <div>
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-slate-900">{title}</h1>
          <p className="mt-0.5 text-sm text-slate-600">{description}</p>
        </div>
      </header>

      <section className={`${qCard} overflow-hidden`}>
        <div className={`grid items-end gap-3 border-b border-slate-200 p-4 sm:grid-cols-2 ${module ? 'xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_160px_160px_auto]' : 'lg:grid-cols-[minmax(0,1fr)_170px_170px_auto]'}`}>
          <div className={module ? '' : 'sm:col-span-2 lg:col-span-1'}>
            <span className={rLabel}>Colaborador</span>
            <SearchableSelect
              tone={theme.tone}
              value={filters.userId}
              onChange={(userId) => change({ userId })}
              options={people.map((person) => ({ value: person.id, label: person.full_name, hint: person.is_active ? person.email : `${person.email} · cuenta inactiva` }))}
              placeholder="Todos"
              emptyLabel="Todos"
              searchPlaceholder="Buscar colaborador"
            />
          </div>
          {module === 'RH' && (
            <div>
              <span className={rLabel}>Expediente de</span>
              <SearchableSelect
                tone={theme.tone}
                value={filters.employeeId}
                onChange={(employeeId) => change({ employeeId })}
                options={employees.map((employee) => ({ value: String(employee.id), label: employee.full_name, hint: employee.employee_code || undefined }))}
                placeholder="Todos"
                emptyLabel="Todos"
                searchPlaceholder="Buscar expediente"
              />
            </div>
          )}
          <div>
            <span className={rLabel}>Desde</span>
            {/* Si «desde» pasa a ser posterior a «hasta», se busca solo ese día. */}
            <DateField required accent={accent} aria-label="Desde" inputClassName={theme.input} max={today} value={filters.from} onChange={(from) => change({ from, to: from > filters.to ? from : filters.to })} />
          </div>
          <div>
            <span className={rLabel}>Hasta</span>
            <DateField required accent={accent} aria-label="Hasta" inputClassName={theme.input} max={today} value={filters.to} onChange={(to) => change({ to, from: filters.from > to ? to : filters.from })} />
          </div>
          <button type="button" className={`${theme.button} h-[42px]`} disabled={isDefault} onClick={() => change(todayFilters())} title="Quitar los filtros y volver a hoy">
            <RotateCcw size={15} /> Restablecer
          </button>
        </div>

        <p className="border-b border-slate-100 px-4 py-2.5 text-xs text-slate-600" role="status">
          {loading ? 'Cargando…' : plural(loaded?.total ?? 0, 'movimiento', 'movimientos')}
        </p>

        <div className={`transition-opacity ${loading && loaded ? 'opacity-50' : ''}`}>
          {loaded && loaded.logs.length > 0 ? (
            groupByDay(loaded.logs).map(([day, logs]) => (
              <section key={day}>
                <h2 className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700">{day}</h2>
                <ul className="divide-y divide-slate-100 border-b border-slate-100">
                  {logs.map((log) => {
                    const { icon: Icon, label, color } = moduleInfo(activityModule(log));
                    const detail = activityDetail(log);
                    return (
                      <li key={log.id} className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-3 gap-y-1.5 px-4 py-3 lg:grid-cols-[44px_minmax(0,1fr)_minmax(0,1.5fr)_130px] lg:items-center">
                        <time dateTime={log.accessed_at} className="pt-0.5 text-sm tabular-nums text-slate-600">{timeOf(log.accessed_at)}</time>
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${theme.avatar}`} aria-hidden>{initialsOf(log.full_name ?? '?')}</span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-slate-900" title={log.full_name ?? undefined}>{log.full_name ?? 'Cuenta no disponible'}</span>
                            <span className="block truncate text-xs text-slate-500" title={log.email ?? undefined}>{log.email}</span>
                          </span>
                        </div>
                        <div className="col-start-2 flex min-w-0 items-start gap-2.5 lg:col-start-auto">
                          <span role="img" aria-label={label} title={label} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: color }}>
                            <Icon size={14} />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm text-slate-900" title={log.action}>{activityText(log.action)}</span>
                            {detail && <span className="block break-words text-xs text-slate-600">{detail}</span>}
                          </span>
                        </div>
                        <span className="col-start-2 truncate text-xs tabular-nums text-slate-500 lg:col-start-auto lg:text-right" title={log.ip_address ? `IP ${log.ip_address}` : undefined}>{log.ip_address ?? 'Sin IP'}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          ) : (
            <p className="px-4 py-14 text-center text-sm text-slate-500">
              {!loaded ? 'Cargando…' : loaded.failed ? 'No se pudo cargar la auditoría.' : 'No hay movimientos con estos filtros.'}
            </p>
          )}
        </div>

        {loaded && loaded.total > PAGE_SIZES[0]! && (
          <Pagination
            page={filters.page}
            totalPages={loaded.totalPages}
            total={loaded.total}
            pageSize={filters.limit}
            loading={loading}
            onPageChange={(page) => change({ page })}
            pageSizeOptions={PAGE_SIZES}
            onPageSizeChange={(limit) => change({ limit })}
          />
        )}
      </section>
    </div>
  );
};
