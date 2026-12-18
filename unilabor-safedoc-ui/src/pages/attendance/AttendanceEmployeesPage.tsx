import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Loader2, RefreshCw, ScanText, Search, Cpu, Building2 } from 'lucide-react';
import {
  getEmployeeSummary,
  listAttendanceEmployees,
  listEmployeesWithGap,
  patchAttendanceEmployee,
  type AttendanceEmployee,
  type EmployeeSummary,
} from '../../api/service.api-attendance-employees';
import { listAttendanceBranches, type AttendanceBranch } from '../../api/service.api-attendance-common';
import { listEmployers, type Employer } from '../../api/service.api-attendance-employers';
import { getApiErrorMessage } from '../../api/service.parsers';
import { Pagination } from '../../components/Pagination';
import { usePaginatedList } from '../../hooks/usePaginatedList';
import { confirmAction } from '../../utils/confirm';
import { notifyError, notifySuccess } from '../../utils/notify';
import { useHasPermission } from '../../utils/permissions';
import { AssignEmployerDrawer } from '../../components/attendance/employees/AssignEmployerDrawer';
import { CurpBatchDrawer } from '../../components/attendance/employees/CurpBatchDrawer';
import { EmployeeQuickEditModal } from '../../components/attendance/employees/EmployeeQuickEditModal';
import { EmployeeSummaryChips } from '../../components/attendance/employees/EmployeeSummaryChips';
import { EmployeesTable } from '../../components/attendance/employees/EmployeesTable';
import { DEFAULT_EMPLOYEE_SORT, EMPLOYEE_SORT_OPTIONS, parseEmployeeSort } from '../../components/attendance/employees/employeeSort';
import { SyncDevicesModal } from '../../components/attendance/employees/SyncDevicesModal';
import { SUMMARY_CHIP_FILTERS, type SummaryChipKey } from '../../components/attendance/employees/readiness';
import { cardClass, inputClass, labelClass, secondaryButtonClass } from '../../components/attendance/employees/ui';

const PAGE_SIZE = 20;
/** La lectura en lote solo se ofrece con más pendientes que estos; con menos basta la ficha. */
const CURP_BATCH_MIN = 10;
const FILTER_KEYS = ['enabled', 'sync_status', 'without_schedule', 'gap', 'without_employer', 'without_curp', 'without_notice'] as const;

const activeChip = (params: URLSearchParams): SummaryChipKey | null => {
  for (const [key, filter] of Object.entries(SUMMARY_CHIP_FILTERS) as Array<[SummaryChipKey, Record<string, string>]>) {
    if (key === 'enabled') continue;
    if (Object.entries(filter).every(([name, value]) => params.get(name) === value)) return key;
  }
  return params.get('enabled') === 'true' && !params.get('sync_status') && !params.get('without_schedule') && !params.get('gap') && !params.get('without_employer') && !params.get('without_curp') && !params.get('without_notice')
    ? 'enabled'
    : null;
};

export const AttendanceEmployeesPage = () => {
  const canWrite = useHasPermission('ATTENDANCE.SCHEDULES.WRITE');
  const canDevices = useHasPermission('ATTENDANCE.DEVICES.MANAGE');
  const [params, setParams] = useSearchParams();
  const branchId = params.get('branch_id') ?? '';
  const enabled = params.get('enabled') ?? '';
  const syncStatus = params.get('sync_status') ?? '';
  const withoutSchedule = params.get('without_schedule') ?? '';
  const gap = params.get('gap') ?? '';
  const employerId = params.get('employer_id') ?? '';
  const withoutEmployer = params.get('without_employer') ?? '';
  const withoutCurp = params.get('without_curp') ?? '';
  const withoutNotice = params.get('without_notice') ?? '';
  const sort = parseEmployeeSort(params.get('sort'));

  const [branches, setBranches] = useState<AttendanceBranch[]>([]);
  const [summary, setSummary] = useState<EmployeeSummary | null>(null);
  const [fetchError, setFetchError] = useState('');
  const [employers, setEmployers] = useState<Employer[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [curpOpen, setCurpOpen] = useState(false);
  const [pendingCurp, setPendingCurp] = useState(0);
  const canIdentity = useHasPermission('ATTENDANCE.IDENTITY.MANAGE');
  const canExpedients = useHasPermission('RH.EMPLOYEE_DOCS.READ');
  const [syncOpen, setSyncOpen] = useState(false);
  const [editing, setEditing] = useState<AttendanceEmployee | null>(null);

  const setParam = useCallback(
    (updates: Record<string, string>) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          Object.entries(updates).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  const filters = useMemo(
    () => ({
      branch_id: branchId, enabled, sync_status: syncStatus, without_schedule: withoutSchedule, gap, sort,
      employer_id: employerId, without_employer: withoutEmployer, without_curp: withoutCurp, without_notice: withoutNotice,
    }),
    [branchId, enabled, syncStatus, withoutSchedule, gap, sort, employerId, withoutEmployer, withoutCurp, withoutNotice],
  );

  const list = usePaginatedList<AttendanceEmployee>(
    async (query) => {
      const { gap: gapFilter, sort: sortFilter, ...rest } = query.filters;
      const base = { ...rest, sort: parseEmployeeSort(sortFilter), search: query.search || undefined };
      if (gapFilter === 'branch' || gapFilter === 'number') {
        const all = await listEmployeesWithGap(gapFilter, base);
        setFetchError('');
        const start = (query.page - 1) * query.limit;
        return {
          data: all.slice(start, start + query.limit),
          pagination: { page: query.page, limit: query.limit, total: all.length, totalPages: Math.max(1, Math.ceil(all.length / query.limit)) },
        };
      }
      const result = await listAttendanceEmployees({ ...base, page: query.page, limit: query.limit });
      setFetchError('');
      return result;
    },
    {
      pageSize: PAGE_SIZE,
      filters,
      initialPage: Math.max(1, Number.parseInt(params.get('page') ?? '', 10) || 1),
      initialSearch: params.get('search') ?? '',
      onError: (err) => setFetchError(getApiErrorMessage(err, 'No se pudieron cargar los colaboradores.')),
    },
  );

  // La busqueda y la pagina tambien viven en la URL: al volver de una ficha la lista queda igual.
  const { search, page, setPage } = list;
  useEffect(() => {
    setParam({ search: search.trim(), page: page > 1 ? String(page) : '' });
  }, [search, page, setParam]);

  // Si la ultima pagina se vacio (alguien salio del filtro), pasa a la ultima que existe.
  const { total, totalPages } = list.pagination;
  const emptied = !list.loading && list.items.length === 0 && total > 0 && page > totalPages;
  useEffect(() => {
    if (emptied) setPage(totalPages);
  }, [emptied, totalPages, setPage]);

  const loadSummary = useCallback(() => {
    const request = getEmployeeSummary(branchId || undefined);
    request.then(setSummary).catch(() => setSummary(null));
    // El lote abarca todas las sucursales: su conteo no depende del filtro.
    (branchId ? getEmployeeSummary() : request).then((data) => setPendingCurp(data.without_curp)).catch(() => setPendingCurp(0));
  }, [branchId]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    listAttendanceBranches().then(setBranches).catch(() => setBranches([]));
    listEmployers().then(setEmployers).catch(() => setEmployers([]));
  }, []);

  const refresh = () => {
    list.reload();
    loadSummary();
  };

  const selectChip = (key: SummaryChipKey | null) => {
    const cleared = Object.fromEntries(FILTER_KEYS.map((name) => [name, '']));
    setParam({ ...cleared, ...(key ? SUMMARY_CHIP_FILTERS[key] : {}) });
  };

  const handleToggle = async (employee: AttendanceEmployee) => {
    if (!employee.is_enabled) {
      if (employee.branch_id === null || !employee.device_employee_number) {
        setEditing(employee);
        notifyError('Para habilitar completa la sucursal y el número de empleado.');
        return;
      }
    } else {
      const confirmed = await confirmAction(
        'Deshabilitar colaborador',
        `${employee.full_name} dejará de checar y se retirará del reloj en la próxima sincronización.`,
        'Deshabilitar',
      );
      if (!confirmed) return;
    }
    try {
      await patchAttendanceEmployee(employee.id, { is_enabled: !employee.is_enabled });
      notifySuccess(employee.is_enabled ? 'Colaborador deshabilitado.' : 'Colaborador habilitado.');
      refresh();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo actualizar al colaborador.'));
    }
  };

  const hasItems = list.items.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-[var(--color-brand-700)]">Colaboradores</h1>
        <div className="flex flex-wrap gap-2">
          {canDevices ? (
            <button type="button" className={secondaryButtonClass} onClick={() => setSyncOpen(true)}>
              <Cpu size={16} aria-hidden="true" /> Sincronizar con relojes
            </button>
          ) : null}
          {canIdentity && canExpedients && pendingCurp > CURP_BATCH_MIN ? (
            <button type="button" className={secondaryButtonClass} title="Lee la CURP de los expedientes de RH" onClick={() => setCurpOpen(true)}>
              <ScanText size={16} aria-hidden="true" /> Leer CURP
            </button>
          ) : null}
          {canWrite ? (
            <button type="button" className={secondaryButtonClass} onClick={() => setAssignOpen(true)}>
              <Building2 size={16} aria-hidden="true" /> Asignar patrón
            </button>
          ) : null}
        </div>
      </div>

      <EmployeeSummaryChips summary={summary} active={activeChip(params)} onSelect={selectChip} />

      <div className={`${cardClass} grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6`}>
        <div>
          <label className={labelClass} htmlFor="e-search">Buscar</label>
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--unilabor-neutral)]" />
            <input id="e-search" className={`${inputClass} pl-9`} placeholder="Nombre, código o n.º de empleado" value={list.search} onChange={(event) => list.setSearch(event.target.value)} />
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="e-branch">Sucursal</label>
          <select id="e-branch" className={inputClass} value={branchId} onChange={(event) => setParam({ branch_id: event.target.value })}>
            <option value="">Todas</option>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="e-employer">Patrón</label>
          <select
            id="e-employer"
            className={inputClass}
            value={withoutEmployer === 'true' ? 'none' : employerId}
            onChange={(event) => {
              const { value } = event.target;
              setParam({ employer_id: value === 'none' ? '' : value, without_employer: value === 'none' ? 'true' : '' });
            }}
          >
            <option value="">Todos</option>
            {employers.map((employer) => <option key={employer.id} value={employer.id}>{employer.legal_name}</option>)}
            <option value="none">Sin patrón</option>
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="e-enabled">Habilitación</label>
          <select id="e-enabled" className={inputClass} value={enabled} onChange={(event) => setParam({ enabled: event.target.value })}>
            <option value="">Todos</option>
            <option value="true">Habilitados</option>
            <option value="false">No habilitados</option>
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="e-sync">Sincronización</label>
          <select
            id="e-sync"
            className={inputClass}
            value={withoutSchedule === 'true' ? 'no_schedule' : syncStatus}
            onChange={(event) => {
              const value = event.target.value;
              setParam({ sync_status: value === 'no_schedule' ? '' : value, without_schedule: value === 'no_schedule' ? 'true' : '', gap: '' });
            }}
          >
            <option value="">Todas</option>
            <option value="synced">Sincronizado</option>
            <option value="pending">Por sincronizar</option>
            <option value="error">Con error</option>
            <option value="not_applicable">No aplica</option>
            <option value="no_schedule">Sin horario</option>
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="e-sort">Ordenar</label>
          <select
            id="e-sort"
            className={inputClass}
            aria-label="Ordenar colaboradores"
            value={sort}
            onChange={(event) => setParam({ sort: event.target.value === DEFAULT_EMPLOYEE_SORT ? '' : event.target.value })}
          >
            {EMPLOYEE_SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/88 shadow-xl shadow-[rgba(15,23,42,0.08)]">
        {list.loading && !hasItems ? (
          <p className="flex items-center justify-center gap-2 p-10 text-sm text-[var(--unilabor-neutral)]">
            <Loader2 size={16} className="animate-spin" /> Cargando colaboradores…
          </p>
        ) : fetchError && !hasItems ? (
          <div className="flex flex-col items-center gap-3 p-10 text-sm">
            <p className="flex items-center gap-2 text-red-800"><AlertTriangle size={16} /> {fetchError}</p>
            <button type="button" className={secondaryButtonClass} onClick={refresh}><RefreshCw size={15} aria-hidden="true" /> Reintentar</button>
          </div>
        ) : !hasItems ? (
          <p className="p-10 text-center text-sm text-[var(--unilabor-neutral)]">No hay colaboradores con estos filtros.</p>
        ) : (
          <div className={list.loading ? 'opacity-60 transition' : 'transition'}>
            <EmployeesTable employees={list.items} canWrite={canWrite} onToggle={(employee) => void handleToggle(employee)} onEdit={setEditing} />
          </div>
        )}
        <Pagination page={list.page} totalPages={list.pagination.totalPages} total={list.pagination.total} pageSize={PAGE_SIZE} onPageChange={list.setPage} loading={list.loading} />
      </div>

      <AssignEmployerDrawer
        open={assignOpen}
        employers={employers}
        branches={branches}
        onClose={() => setAssignOpen(false)}
        onDone={() => {
          setAssignOpen(false);
          refresh();
        }}
      />
      <CurpBatchDrawer open={curpOpen} onClose={() => setCurpOpen(false)} onSaved={refresh} />
      {syncOpen ? <SyncDevicesModal onClose={() => setSyncOpen(false)} onSynced={refresh} /> : null}
      {editing ? (
        <EmployeeQuickEditModal
          employee={editing}
          branches={branches}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
};
