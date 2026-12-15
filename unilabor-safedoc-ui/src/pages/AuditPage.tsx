import { History, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getApiErrorMessage, listAuditActivity, listAuditPeople } from '../api/service';
import { activityDetail, activityModule, activityText, groupByDay, timeOf } from '../components/admin/audit/auditModel';
import { moduleInfo, plural } from '../components/admin/roles/rolesModel';
import { ADMIN, rGhostButton, rInput, rLabel } from '../components/admin/roles/rolesStyles';
import { initialsOf } from '../components/admin/users/usersModel';
import { DateField } from '../components/DateField';
import { Pagination } from '../components/Pagination';
import { qCard } from '../components/quality/ui/qualityStyles';
import { SearchableSelect } from '../components/SearchableSelect';
import type { AuditActivity, AuditPerson } from '../types/models';
import { todayIsoDate } from '../utils/dateInput';
import { notifyError } from '../utils/notify';

const PAGE_SIZES = [30, 50, 70];

interface Filters {
  userId: string;
  from: string;
  to: string;
  page: number;
  limit: number;
}

const todayFilters = (): Filters => ({ userId: '', from: todayIsoDate(), to: todayIsoDate(), page: 1, limit: PAGE_SIZES[0]! });

interface Loaded {
  /** Filtros con los que se pidió: si ya no son los de la pantalla, la lista está por cambiar. */
  filters: Filters;
  logs: AuditActivity[];
  total: number;
  totalPages: number;
  failed: boolean;
}

/** Bitácora de todo SafeDoc: quién hizo qué y cuándo. Abre con el día de hoy. */
export const AuditPage = () => {
  const [filters, setFilters] = useState(todayFilters);
  const [people, setPeople] = useState<AuditPerson[]>([]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const loading = loaded?.filters !== filters;
  const today = todayIsoDate();
  const isDefault = !filters.userId && filters.from === today && filters.to === today;

  // Cualquier cambio de filtro regresa a la primera página.
  const change = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, page: 1, ...patch }));

  useEffect(() => {
    listAuditPeople()
      .then(setPeople)
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudieron cargar los colaboradores')));
  }, []);

  useEffect(() => {
    let alive = true;
    listAuditActivity({ from: filters.from, to: filters.to, user_id: filters.userId || undefined, page: filters.page, limit: filters.limit })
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
  }, [filters]);

  return (
    <div className="space-y-5">
      <header className="flex items-start gap-3.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white" style={{ background: ADMIN.to }} aria-hidden>
          <History size={21} strokeWidth={1.8} />
        </span>
        <div>
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-slate-900">Auditoría</h1>
          <p className="mt-0.5 text-sm text-slate-600">Quién hizo qué y cuándo, en todos los módulos.</p>
        </div>
      </header>

      <section className={`${qCard} overflow-hidden`}>
        <div className="grid items-end gap-3 border-b border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_170px_170px_auto]">
          <div className="sm:col-span-2 lg:col-span-1">
            <span className={rLabel}>Colaborador</span>
            <SearchableSelect
              tone="admin"
              value={filters.userId}
              onChange={(userId) => change({ userId })}
              options={people.map((person) => ({ value: person.id, label: person.full_name, hint: person.is_active ? person.email : `${person.email} · cuenta inactiva` }))}
              placeholder="Todos"
              emptyLabel="Todos"
              searchPlaceholder="Buscar colaborador"
            />
          </div>
          <div>
            <span className={rLabel}>Desde</span>
            {/* Si «desde» pasa a ser posterior a «hasta», se busca solo ese día. */}
            <DateField required accent={ADMIN} aria-label="Desde" inputClassName={rInput} max={today} value={filters.from} onChange={(from) => change({ from, to: from > filters.to ? from : filters.to })} />
          </div>
          <div>
            <span className={rLabel}>Hasta</span>
            <DateField required accent={ADMIN} aria-label="Hasta" inputClassName={rInput} max={today} value={filters.to} onChange={(to) => change({ to, from: filters.from > to ? to : filters.from })} />
          </div>
          <button type="button" className={`${rGhostButton} h-[42px]`} disabled={isDefault} onClick={() => change(todayFilters())} title="Volver a hoy y a todos los colaboradores">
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
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[11px] font-semibold text-indigo-900" aria-hidden>{initialsOf(log.full_name ?? '?')}</span>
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
