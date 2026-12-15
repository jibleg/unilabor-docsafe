import { AlertTriangle, ChevronRight, FlaskConical, ListPlus, MapPinned, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getAnalyticalCatalogs,
  listAnalytes,
  listBranchAnalytes,
  type Analyte,
  type AnalyticalCatalogs,
  type BranchAnalyte,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { AssignAnalytesModal } from '../../components/analytical/AssignAnalytesModal';
import { BranchAnalyteDrawer } from '../../components/analytical/BranchAnalyteDrawer';
import { AnalyticalPageHeader, AnalyticalPrimaryButton, EmptyState } from '../../components/analytical/ui/analyticalUi';
import {
  ANALYTICAL,
  aInput,
  branchButtonLabel,
  pct,
  shortBranch,
} from '../../components/analytical/ui/analyticalStyles';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { notifyError } from '../../utils/notify';
import { useHasPermission } from '../../utils/permissions';
import { matchesSearch } from '../../utils/search';
import { AreaHeading } from '../../components/analytical/ui/AreaLabel';
import { areaStyle } from '../../components/analytical/ui/areaStyles';

/** Analitos que evalúa cada sucursal, con su equipo, límite vigente y químicos. */
const AnalyticalBranchesPage = () => {
  const canManage = useHasPermission('ANALYTICAL.CATALOG.MANAGE');
  const [catalogs, setCatalogs] = useState<AnalyticalCatalogs>({ areas: [], sources: [], branches: [] });
  const [analytes, setAnalytes] = useState<Analyte[]>([]);
  const [rows, setRows] = useState<BranchAnalyte[]>([]);
  const [branchId, setBranchId] = useState<string>('');
  const [showInactive, setShowInactive] = useState<'active' | 'all'>('active');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);
  const [assigning, setAssigning] = useState(false);

  const loadCatalogs = useCallback(async () => {
    try {
      const [nextCatalogs, nextAnalytes] = await Promise.all([getAnalyticalCatalogs(), listAnalytes()]);
      setCatalogs(nextCatalogs);
      setAnalytes(nextAnalytes);
      setBranchId((current) => current || String(nextCatalogs.branches[0]?.id ?? ''));
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron cargar los catálogos.'));
    }
  }, []);

  const loadRows = useCallback(async () => {
    if (!branchId) return;
    try {
      setRows(await listBranchAnalytes(Number(branchId), true));
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron cargar los analitos de la sucursal.'));
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    void loadCatalogs();
  }, [loadCatalogs]);
  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const branch = catalogs.branches.find((b) => String(b.id) === branchId) ?? null;
  const visible = rows.filter(
    (row) => (showInactive === 'all' || row.is_active) && matchesSearch(search, row.analyte_name, row.area_name, row.asset_label),
  );
  const byArea = useMemo(
    () =>
      visible.reduce<Map<string, BranchAnalyte[]>>((map, row) => {
        map.set(row.area_name, [...(map.get(row.area_name) ?? []), row]);
        return map;
      }, new Map()),
    [visible],
  );
  const active = rows.filter((row) => row.is_active);
  const withoutLimit = active.filter((row) => !row.current_limit).length;
  const withoutAnalyst = active.filter((row) => !row.analysts.length).length;
  const assignedWithoutAsset = useMemo(
    () => new Set(rows.filter((row) => row.is_active && !row.asset_id).map((row) => row.analyte_id)),
    [rows],
  );
  const opened = rows.find((row) => row.id === openId) ?? null;

  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={MapPinned}
        title="Analitos por sucursal"
        subtitle="Qué analitos evalúa cada sucursal, con qué límites y quién los captura."
        actions={
          canManage && branch ? (
            <AnalyticalPrimaryButton onClick={() => setAssigning(true)}>
              <ListPlus size={16} /> Asignar analitos
            </AnalyticalPrimaryButton>
          ) : null
        }
      >
        {catalogs.branches.length > 0 && (
          <div className="overflow-x-auto">
            <QualitySegmented
              accent={ANALYTICAL}
              size="field"
              ariaLabel="Sucursal"
              value={branchId}
              onChange={(value) => {
                setBranchId(value);
                setOpenId(null);
              }}
              options={catalogs.branches.map((b) => ({ value: String(b.id), label: branchButtonLabel(b.name), title: b.name }))}
            />
          </div>
        )}
      </AnalyticalPageHeader>

      {active.length > 0 && (withoutLimit > 0 || withoutAnalyst > 0) && (
        <div className="flex flex-wrap gap-2 text-xs">
          {withoutLimit > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-800">
              <AlertTriangle size={13} /> {withoutLimit} sin límite vigente
            </span>
          )}
          {withoutAnalyst > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-800">
              <AlertTriangle size={13} /> {withoutAnalyst} sin químico
            </span>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className={`${aInput} pl-9`} placeholder="Buscar analito o equipo" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <QualitySegmented
          accent={ANALYTICAL}
          size="field"
          ariaLabel="Estado"
          value={showInactive}
          onChange={setShowInactive}
          options={[
            { value: 'active', label: 'Activos' },
            { value: 'all', label: 'Todos' },
          ]}
        />
      </div>

      <div className={`${qCard} overflow-hidden`}>
        {loading ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">Cargando…</p>
        ) : !visible.length ? (
          <EmptyState
            icon={FlaskConical}
            title={rows.length ? 'Sin coincidencias' : `${branch ? shortBranch(branch.name) : 'La sucursal'} aún no tiene analitos`}
            hint={canManage && !rows.length ? 'Use «Asignar analitos» para elegirlos del catálogo.' : undefined}
          />
        ) : (
          [...byArea.entries()].map(([area, items]) => (
            <div key={area}>
              <div className={`px-4 py-2 ${areaStyle(area).tint}`}>
                <AreaHeading area={area} count={items.length} bare />
              </div>
              <ul className="divide-y divide-slate-100">
                {items.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(row.id)}
                      className={`grid w-full grid-cols-1 items-center gap-2 px-4 py-3 text-left transition hover:bg-lime-50/40 sm:grid-cols-[1.4fr_1.6fr_1.4fr_auto] ${row.is_active ? '' : 'opacity-50'}`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">{row.analyte_name}</p>
                        <p className="truncate text-xs text-slate-500">{row.asset_label ?? 'Sin equipo especificado'}</p>
                      </div>
                      <div className="text-xs">
                        {row.current_limit ? (
                          <>
                            <p className="font-medium text-slate-700">{row.current_limit.source_name}</p>
                            <p className="tabular-nums text-slate-500">
                              CV {pct(row.current_limit.allowable_cv)} · Sesgo {pct(row.current_limit.allowable_bias)} · ET {pct(row.current_limit.allowable_te)}
                            </p>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                            <AlertTriangle size={12} /> Sin límite vigente
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {row.analysts.length ? (
                          row.analysts.map((a) => (
                            <span key={a.user_id} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">{a.full_name}</span>
                          ))
                        ) : (
                          <span className="text-xs text-amber-700">Sin químico</span>
                        )}
                      </div>
                      <ChevronRight size={16} className="hidden text-slate-400 sm:block" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>

      <BranchAnalyteDrawer
        branchAnalyte={opened}
        sources={catalogs.sources}
        canManage={canManage}
        onClose={() => setOpenId(null)}
        onChanged={loadRows}
      />

      {assigning && branch && (
        <AssignAnalytesModal
          branch={branch}
          analytes={analytes}
          assignedWithoutAsset={assignedWithoutAsset}
          onClose={() => setAssigning(false)}
          onSaved={() => {
            setAssigning(false);
            void loadRows();
            void loadCatalogs();
          }}
        />
      )}
    </div>
  );
};

export default AnalyticalBranchesPage;
