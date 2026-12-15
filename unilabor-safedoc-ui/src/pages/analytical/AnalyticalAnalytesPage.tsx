import { BookMarked, FlaskConical, Layers, Pencil, Plus, Search, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getAnalyticalCatalogs,
  listAnalytes,
  updateAnalyte,
  type Analyte,
  type AnalyticalCatalogItem,
  type AnalyticalCatalogs,
  type SimpleCatalogKind,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { AnalyteFormDrawer } from '../../components/analytical/AnalyteFormDrawer';
import { CatalogFormModal } from '../../components/analytical/CatalogFormModal';
import { CatalogPanel } from '../../components/analytical/CatalogPanel';
import { TrendSettingsCard } from '../../components/analytical/TrendSettingsCard';
import { WestgardPoliciesPanel } from '../../components/analytical/WestgardPoliciesPanel';
import { AnalyticalPageHeader, AnalyticalPrimaryButton, AnalyticalToggle, EmptyState } from '../../components/analytical/ui/analyticalUi';
import { ANALYTICAL, aIconButton, aInput } from '../../components/analytical/ui/analyticalStyles';
import { Pagination } from '../../components/Pagination';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { QualityTabs } from '../../components/quality/ui/QualityTabs';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { useHasPermission } from '../../utils/permissions';
import { notifyError, notifySuccess } from '../../utils/notify';
import { matchesSearch } from '../../utils/search';
import { AreaTag } from '../../components/analytical/ui/AreaLabel';

type Tab = 'analytes' | 'areas' | 'sources' | 'rules';
type StatusFilter = 'active' | 'all';

const PAGE_SIZES = [30, 50, 70];

/** Catálogo general de analitos, áreas y fuentes de especificación. */
const AnalyticalAnalytesPage = () => {
  const canManage = useHasPermission('ANALYTICAL.CATALOG.MANAGE');
  const [tab, setTab] = useState<Tab>('analytes');
  const [catalogs, setCatalogs] = useState<AnalyticalCatalogs>({ areas: [], sources: [], branches: [] });
  const [analytes, setAnalytes] = useState<Analyte[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState<string>('all');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]!);
  const [drawer, setDrawer] = useState<{ open: boolean; analyte: Analyte | null }>({ open: false, analyte: null });

  /** Modal de área o fuente abierto: `item` null = alta. */
  const [catalogForm, setCatalogForm] = useState<{ kind: SimpleCatalogKind; item: AnalyticalCatalogItem | null } | null>(null);

  const load = useCallback(async () => {
    try {
      const [nextCatalogs, nextAnalytes] = await Promise.all([getAnalyticalCatalogs(true), listAnalytes(true)]);
      setCatalogs(nextCatalogs);
      setAnalytes(nextAnalytes);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo cargar el catálogo.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(
    () =>
      analytes.filter(
        (a) =>
          (status === 'all' || a.is_active) &&
          (areaFilter === 'all' || String(a.area_id) === areaFilter) &&
          matchesSearch(search, a.name, a.area_name, a.measurement_unit),
      ),
    [analytes, status, areaFilter, search],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const analyteCount = useMemo(() => {
    const map = new Map<number, number>();
    for (const analyte of analytes) map.set(analyte.area_id, (map.get(analyte.area_id) ?? 0) + 1);
    return map;
  }, [analytes]);
  const activeAreas = catalogs.areas.filter((area) => area.is_active);

  const toggleActive = async (analyte: Analyte, next: boolean) => {
    try {
      await updateAnalyte(analyte.id, { is_active: next });
      notifySuccess(next ? 'Analito activado.' : 'Analito dado de baja.');
      void load();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo actualizar el analito.'));
    }
  };

  const tabs = [
    { key: 'analytes', label: 'Analitos', icon: <FlaskConical size={15} />, badge: String(analytes.filter((a) => a.is_active).length) },
    { key: 'areas', label: 'Áreas', icon: <Layers size={15} /> },
    { key: 'sources', label: 'Fuentes', icon: <BookMarked size={15} /> },
    { key: 'rules', label: 'Reglas de control', icon: <ShieldCheck size={15} /> },
  ];

  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={FlaskConical}
        title="Analitos"
        subtitle="Catálogo general y reglas de control. Cada sucursal elige sus analitos en «Por sucursal»."
        actions={
          canManage && tab === 'analytes' ? (
            <AnalyticalPrimaryButton onClick={() => setDrawer({ open: true, analyte: null })} disabled={!activeAreas.length}>
              <Plus size={16} /> Nuevo analito
            </AnalyticalPrimaryButton>
          ) : canManage && (tab === 'areas' || tab === 'sources') ? (
            <AnalyticalPrimaryButton onClick={() => setCatalogForm({ kind: tab, item: null })}>
              <Plus size={16} /> {tab === 'areas' ? 'Nueva área' : 'Nueva fuente'}
            </AnalyticalPrimaryButton>
          ) : null
        }
      />

      <QualityTabs tabs={tabs} active={tab} onChange={(key) => setTab(key as Tab)} ariaLabel="Catálogos" accent={ANALYTICAL} />

      {tab === 'analytes' && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                className={`${aInput} pl-9`}
                placeholder="Buscar analito"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <select
              className={aInput.replace('w-full', 'h-[42px] w-auto')}
              value={areaFilter}
              aria-label="Área"
              onChange={(e) => {
                setAreaFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">Todas las áreas</option>
              {catalogs.areas.map((area) => (
                <option key={area.id} value={area.id}>{area.name}</option>
              ))}
            </select>
            <QualitySegmented
              accent={ANALYTICAL}
              size="field"
              ariaLabel="Estado"
              value={status}
              onChange={(value) => {
                setStatus(value);
                setPage(1);
              }}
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
                title={analytes.length ? 'Sin coincidencias' : 'Aún no hay analitos'}
                hint={analytes.length ? 'Pruebe con otro filtro.' : 'Dé de alta los analitos y después asígnelos a cada sucursal.'}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50/70 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Analito</th>
                      <th className="px-4 py-2.5">Área</th>
                      <th className="px-4 py-2.5">Unidad</th>
                      <th className="px-4 py-2.5 text-center">Niveles</th>
                      <th className="px-4 py-2.5 text-center">Sucursales</th>
                      {canManage && <th className="px-4 py-2.5" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visible.map((analyte) => (
                      <tr key={analyte.id} className={analyte.is_active ? '' : 'text-slate-400'}>
                        <td className="px-4 py-2.5 font-medium text-slate-800">
                          <span className={analyte.is_active ? '' : 'text-slate-400 line-through'}>{analyte.name}</span>
                        </td>
                        <td className="px-4 py-2.5"><AreaTag area={analyte.area_name} /></td>
                        <td className="px-4 py-2.5">{analyte.measurement_unit ?? '—'}</td>
                        <td className="px-4 py-2.5 text-center tabular-nums">{analyte.level_count}</td>
                        <td className="px-4 py-2.5 text-center tabular-nums">{analyte.branch_count || '—'}</td>
                        {canManage && (
                          <td className="px-4 py-2.5">
                            <div className="flex items-center justify-end gap-2">
                              <button type="button" className={aIconButton} title="Editar" aria-label="Editar" onClick={() => setDrawer({ open: true, analyte })}>
                                <Pencil size={15} />
                              </button>
                              <AnalyticalToggle
                                checked={analyte.is_active}
                                label={analyte.is_active ? 'Activo' : 'Dado de baja'}
                                onChange={(next) => toggleActive(analyte, next)}
                              />
                            </div>
                          </td>
                        )}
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
        </>
      )}

      {tab === 'areas' && (
        <CatalogPanel
          kind="areas"
          items={catalogs.areas}
          analyteCount={analyteCount}
          canManage={canManage}
          onEdit={(item) => setCatalogForm({ kind: 'areas', item })}
          onChanged={() => void load()}
        />
      )}
      {tab === 'sources' && (
        <CatalogPanel
          kind="sources"
          items={catalogs.sources}
          canManage={canManage}
          onEdit={(item) => setCatalogForm({ kind: 'sources', item })}
          onChanged={() => void load()}
        />
      )}
      {tab === 'rules' && (
        <div className="space-y-5">
          <WestgardPoliciesPanel canManage={canManage} />
          <TrendSettingsCard canManage={canManage} />
        </div>
      )}

      {catalogForm && (
        <CatalogFormModal
          kind={catalogForm.kind}
          item={catalogForm.item}
          onClose={() => setCatalogForm(null)}
          onSaved={() => {
            setCatalogForm(null);
            void load();
          }}
        />
      )}
      <AnalyteFormDrawer
        open={drawer.open}
        analyte={drawer.analyte}
        areas={activeAreas}
        onClose={() => setDrawer((prev) => ({ ...prev, open: false }))}
        onSaved={() => {
          setDrawer((prev) => ({ ...prev, open: false }));
          void load();
        }}
      />
    </div>
  );
};

export default AnalyticalAnalytesPage;
