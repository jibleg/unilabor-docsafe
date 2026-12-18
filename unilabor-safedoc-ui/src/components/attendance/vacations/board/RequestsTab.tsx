import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { listRequests, VACATION_PATHS, type RequestSort } from '../../../../api/service.api-vacations';
import { openAttendanceFile } from '../../../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { MultiSelectFilter } from '../../../MultiSelectFilter';
import { Pagination } from '../../../Pagination';
import type { Paged, VacationRequestItem } from '../../../../types/vacations';
import { notifyError } from '../../../../utils/notify';
import { cardClass, inputClass } from '../../employees/ui';
import { RequestsTable } from '../RequestsTable';
import { KIND_LABELS, STATUS_LABELS } from '../vacationFormat';
import { ResolveDrawer } from './ResolveDrawer';

interface RequestsTabProps {
  semesterId: number;
  branchId: string;
  canManage: boolean;
  reloadKey: number;
  /** Hoy ('YYYY-MM-DD'), para los años de antigüedad. */
  today: string;
  onChanged: () => void;
}

const SORT_OPTIONS: Array<{ value: RequestSort; label: string }> = [
  { value: 'seniority_desc', label: 'Antigüedad descendente' },
  { value: 'seniority_asc', label: 'Antigüedad ascendente' },
  { value: 'name_asc', label: 'Nombre ascendente' },
  { value: 'name_desc', label: 'Nombre descendente' },
];

const STATUS_OPTIONS = Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }));
const KIND_OPTIONS = Object.entries(KIND_LABELS)
  .filter(([value]) => value !== 'collective')
  .map(([value, label]) => ({ value, label }));
const PAGE_SIZES = [30, 50, 70];

/** Bandeja de RH: solicitudes y cambios del semestre; por omisión, la mayor antigüedad primero. */
export const RequestsTab = ({ semesterId, branchId, canManage, reloadKey, today, onChanged }: RequestsTabProps) => {
  const [status, setStatus] = useState<string[]>(['submitted']);
  const [kind, setKind] = useState<string[]>(KIND_OPTIONS.map((option) => option.value));
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<RequestSort>('seniority_desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(30);
  const [result, setResult] = useState<Paged<VacationRequestItem> | null>(null);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [localReload, setLocalReload] = useState(0);
  const [scope, setScope] = useState(`${semesterId}|${branchId}`);
  // Al cambiar de semestre o sucursal se vuelve a la primera pagina (ajuste durante el render).
  if (scope !== `${semesterId}|${branchId}`) {
    setScope(`${semesterId}|${branchId}`);
    setPage(1);
  }
  const withReset = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };


  useEffect(() => {
    let active = true;
    const handle = window.setTimeout(() => {
      setLoading(true);
      listRequests({ semester_id: semesterId, branch_id: branchId, status: status.join(','), kind: kind.length === KIND_OPTIONS.length ? '' : kind.join(','), search: search.trim(), sort, page, limit })
        .then((data) => active && setResult(data))
        .catch((err) => active && notifyError(getApiErrorMessage(err, 'No se pudieron cargar las solicitudes.')))
        .finally(() => active && setLoading(false));
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [semesterId, branchId, status, kind, search, sort, page, limit, reloadKey, localReload]);

  return (
    <div className={cardClass}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input className={`${inputClass} max-w-xs`} placeholder="Buscar colaborador o folio…" value={search} onChange={(event) => withReset(setSearch)(event.target.value)} />
        <div className="w-48">
          <MultiSelectFilter values={status} options={STATUS_OPTIONS} onChange={withReset(setStatus)} defaultValues={['submitted']} allLabel="Todos los estados" />
        </div>
        <div className="w-56">
          <MultiSelectFilter values={kind} options={KIND_OPTIONS} onChange={withReset(setKind)} defaultValues={KIND_OPTIONS.map((option) => option.value)} allLabel="Todos los trámites" />
        </div>
        <select
          className={`${inputClass} !w-56`}
          aria-label="Ordenar por"
          title="Ordenar por"
          value={sort}
          onChange={(event) => withReset(setSort)(event.target.value as RequestSort)}
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {loading ? <Loader2 size={16} className="animate-spin text-[var(--unilabor-neutral)]" aria-hidden="true" /> : null}
      </div>
      <RequestsTable
        items={result?.data ?? []}
        showEmployee
        today={today}
        onOpen={(item) => setOpenId(item.id)}
        onPdf={(item) => void openAttendanceFile(VACATION_PATHS.requestPdf(item.id)).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo abrir el PDF.')))}
        empty="Sin solicitudes con estos filtros."
      />
      {result && result.pagination.total > 30 ? (
        <div className="mt-3">
          <Pagination
            page={result.pagination.page}
            totalPages={result.pagination.pages}
            total={result.pagination.total}
            pageSize={limit}
            onPageChange={setPage}
            pageSizeOptions={PAGE_SIZES}
            onPageSizeChange={withReset(setLimit)}
          />
        </div>
      ) : null}
      <ResolveDrawer
        requestId={openId}
        canManage={canManage}
        onClose={() => setOpenId(null)}
        onResolved={() => {
          setLocalReload((value) => value + 1);
          onChanged();
        }}
      />
    </div>
  );
};
