import { CircleCheck, CircleDashed, Hourglass, ListChecks, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  getAnalyticalCatalogs,
  listFollowups,
  type AnalyticalBranch,
  type FollowupKind,
  type FollowupListItem,
  type FollowupStatus,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { FollowupDrawer } from '../../components/analytical/followup/FollowupDrawer';
import { FollowupKindPill, FollowupStatusPill } from '../../components/analytical/followup/FollowupParts';
import { AreaChip } from '../../components/analytical/ui/AreaChip';
import { AnalyticalPageHeader, EmptyState } from '../../components/analytical/ui/analyticalUi';
import {
  ANALYTICAL,
  aInput,
  alertLabel,
  branchButtonLabel,
  monthLabel,
  shortBranch,
} from '../../components/analytical/ui/analyticalStyles';
import { Pagination } from '../../components/Pagination';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { QualityStatTile } from '../../components/quality/ui/QualityStatTile';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { notifyError } from '../../utils/notify';
import { AreaTag } from '../../components/analytical/ui/AreaLabel';

type StatusFilter = 'ACTIVE' | FollowupStatus | 'ALL';
type KindFilter = 'ALL' | FollowupKind;

const PAGE_SIZES = [30, 50, 70];

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'ACTIVE', label: 'Por atender' },
  { value: 'OPEN', label: 'Pendientes' },
  { value: 'SUBMITTED', label: 'En revisión' },
  { value: 'CLOSED', label: 'Cerrados' },
  { value: 'VOIDED', label: 'Anulados' },
  { value: 'ALL', label: 'Todos' },
];

/**
 * Seguimiento de las alertas del ANA-REG-053 (ANA-PRC-003 p. 14 y p. 50):
 * fichas de incumplimiento y revisiones de σ < 4, cambio de regla y tendencia.
 */
const AnalyticalFollowupsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [branches, setBranches] = useState<AnalyticalBranch[]>([]);
  const [status, setStatus] = useState<StatusFilter>('ACTIVE');
  const [kind, setKind] = useState<KindFilter>('ALL');
  const [rows, setRows] = useState<FollowupListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]!);
  const openId = Number(searchParams.get('id')) || null;
  const branchId = searchParams.get('branch') ?? 'all';
  const area = searchParams.get('area');

  /** Cambia los parámetros indicados; `null` los quita. */
  const updateParams = (patch: Record<string, string | null>) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );
  const setOpenId = (id: number | null) => updateParams({ id: id ? String(id) : null });

  useEffect(() => {
    getAnalyticalCatalogs()
      // Solo sucursales con analitos; incluye las que ya solo tienen historial.
      .then((catalogs) => setBranches(catalogs.branches.filter((branch) => branch.assigned_analytes > 0)))
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudieron cargar las sucursales.')));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await listFollowups(branchId === 'all' ? {} : { branch_id: Number(branchId) }));
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo cargar el seguimiento.'));
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    void load();
  }, [load]);

  const scoped = useMemo(() => (area ? rows.filter((row) => row.area_name === area) : rows), [rows, area]);

  const counts = useMemo(
    () => ({
      open: scoped.filter((r) => r.status === 'OPEN').length,
      submitted: scoped.filter((r) => r.status === 'SUBMITTED').length,
      closed: scoped.filter((r) => r.status === 'CLOSED').length,
      nonconformities: scoped.filter((r) => r.kind === 'NONCONFORMITY' && (r.status === 'OPEN' || r.status === 'SUBMITTED')).length,
    }),
    [scoped],
  );

  const filtered = useMemo(
    () =>
      scoped.filter(
        (row) =>
          (status === 'ALL' ||
            (status === 'ACTIVE' ? row.status === 'OPEN' || row.status === 'SUBMITTED' : row.status === status)) &&
          (kind === 'ALL' || row.kind === kind),
      ),
    [scoped, status, kind],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  /** Tarjeta como filtro de la tabla: pulsarla de nuevo vuelve a «Por atender». */
  const tile = (nextStatus: StatusFilter, nextKind: KindFilter = 'ALL') => {
    const active = status === nextStatus && kind === nextKind;
    return {
      active,
      onClick: () => {
        setStatus(active ? 'ACTIVE' : nextStatus);
        setKind(active ? 'ALL' : nextKind);
        setPage(1);
      },
    };
  };

  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={ListChecks}
        title="Seguimiento"
        subtitle="Incumplimientos y revisiones de cada alerta del mes. Llena el químico asignado; cierra el revisor."
      >
        <div className="flex flex-wrap items-center gap-3">
          {branches.length > 0 && (
            <div className="overflow-x-auto">
              <QualitySegmented
                accent={ANALYTICAL}
                size="field"
                ariaLabel="Sucursal"
                value={branchId}
                onChange={(value) => {
                  updateParams({ branch: value === 'all' ? null : value, area: null });
                  setPage(1);
                }}
                options={[
                  { value: 'all', label: 'TODAS', title: 'Todas las sucursales' },
                  ...branches.map((b) => ({ value: String(b.id), label: branchButtonLabel(b.name), title: b.name })),
                ]}
              />
            </div>
          )}
          {area && <AreaChip area={area} onClear={() => updateParams({ area: null })} />}
        </div>
      </AnalyticalPageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <QualityStatTile icon={CircleDashed} tone="amber" index={0} label="Pendientes" value={counts.open} hint="por llenar" {...tile('OPEN')} />
        <QualityStatTile icon={Hourglass} tone="sky" index={1} label="En revisión" value={counts.submitted} {...tile('SUBMITTED')} />
        <QualityStatTile icon={ShieldAlert} tone="rose" index={2} label="Incumplimientos" value={counts.nonconformities} hint="sin cerrar" {...tile('ACTIVE', 'NONCONFORMITY')} />
        <QualityStatTile icon={CircleCheck} tone="emerald" index={3} label="Cerrados" value={counts.closed} {...tile('CLOSED')} />
      </div>

      <div className={`${qCard} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3">
          <div className="overflow-x-auto">
            <QualitySegmented
              accent={ANALYTICAL}
              size="field"
              ariaLabel="Estado"
              value={status}
              onChange={(value) => {
                setStatus(value);
                setPage(1);
              }}
              options={STATUS_OPTIONS}
            />
          </div>
          <select
            className={aInput.replace('w-full', 'h-[42px] w-auto')}
            aria-label="Tipo"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as KindFilter);
              setPage(1);
            }}
          >
            <option value="ALL">Todos los tipos</option>
            <option value="NONCONFORMITY">Incumplimientos</option>
            <option value="REVIEW">Revisiones</option>
          </select>
        </div>

        {loading && !rows.length ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">Cargando…</p>
        ) : !filtered.length ? (
          <EmptyState
            icon={ListChecks}
            title={rows.length ? 'Nada con este filtro' : 'Sin seguimientos'}
            hint="Se crean solos al capturar un mes con alertas."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-slate-50/70 text-left text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Analito</th>
                  <th className="px-3 py-2.5">Mes</th>
                  <th className="px-3 py-2.5">Alerta</th>
                  <th className="px-3 py-2.5">Tipo</th>
                  <th className="px-3 py-2.5">Estado</th>
                  <th className="px-3 py-2.5 text-right">Acciones abiertas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((row) => (
                  <tr
                    key={row.id}
                    className={`cursor-pointer transition hover:bg-lime-50/40 ${row.status === 'VOIDED' ? 'opacity-60' : ''}`}
                    onClick={() => setOpenId(row.id)}
                  >
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-800">{row.analyte_name}</p>
                      <p className="mt-0.5 whitespace-nowrap text-xs text-slate-500"><AreaTag area={row.area_name} /> {shortBranch(row.branch_name)}</p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">{monthLabel(row.period_month)}</td>
                    <td className="max-w-[340px] px-3 py-2.5">
                      <p className="font-medium text-slate-700">{alertLabel(row.alert_code, row.level)}</p>
                      <p className="truncate text-xs text-slate-500" title={row.alert_message}>
                        {row.alert_message}
                      </p>
                    </td>
                    <td className="px-3 py-2.5"><FollowupKindPill kind={row.kind} /></td>
                    <td className="px-3 py-2.5"><FollowupStatusPill status={row.status} /></td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{row.kind === 'NONCONFORMITY' ? row.open_actions : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {filtered.length > PAGE_SIZES[0]! && (
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            total={filtered.length}
            pageSize={pageSize}
            onPageChange={setPage}
            pageSizeOptions={PAGE_SIZES}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            tone="quality"
          />
        )}
      </div>

      <FollowupDrawer followupId={openId} onClose={() => setOpenId(null)} onChanged={() => void load()} />
    </div>
  );
};

export default AnalyticalFollowupsPage;
