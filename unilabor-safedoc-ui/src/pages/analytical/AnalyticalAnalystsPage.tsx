import { Search, UserCog } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getAnalystAssignments,
  listAnalystCandidates,
  listBranchAnalytes,
  setAnalystAssignments,
  type AnalystCandidate,
  type BranchAnalyte,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { AnalyticalPageHeader, AnalyticalPrimaryButton, AnalyticalToggle, EmptyState } from '../../components/analytical/ui/analyticalUi';
import { aGhostButton, aInput } from '../../components/analytical/ui/analyticalStyles';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { notifyError, notifySuccess } from '../../utils/notify';
import { matchesSearch } from '../../utils/search';
import { AreaTag } from '../../components/analytical/ui/AreaLabel';

const sameSet = (a: Set<number>, b: Set<number>) => a.size === b.size && [...a].every((id) => b.has(id));

/** Asignación por químico: qué analitos captura en cada sucursal. */
const AnalyticalAnalystsPage = () => {
  const [candidates, setCandidates] = useState<AnalystCandidate[]>([]);
  const [rows, setRows] = useState<BranchAnalyte[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [original, setOriginal] = useState<Set<number>>(new Set());
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState('');
  const [analyteSearch, setAnalyteSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadBase = useCallback(async () => {
    try {
      const [nextCandidates, nextRows] = await Promise.all([listAnalystCandidates(), listBranchAnalytes()]);
      setCandidates(nextCandidates);
      setRows(nextRows);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron cargar los químicos.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getAnalystAssignments(userId)
      .then((ids) => {
        if (cancelled) return;
        setOriginal(new Set(ids));
        setSelected(new Set(ids));
      })
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudieron cargar las asignaciones.')));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const dirty = !sameSet(original, selected);
  const person = candidates.find((c) => c.user_id === userId) ?? null;
  const visibleCandidates = candidates.filter((c) => matchesSearch(search, c.full_name, c.email));

  const byBranch = useMemo(() => {
    const map = new Map<string, BranchAnalyte[]>();
    rows
      .filter((row) => matchesSearch(analyteSearch, row.analyte_name, row.area_name, row.asset_label))
      .forEach((row) => map.set(row.branch_name, [...(map.get(row.branch_name) ?? []), row]));
    return map;
  }, [rows, analyteSearch]);

  const toggle = (id: number) =>
    setSelected((prev) => {
      const copy = new Set(prev);
      if (copy.has(id)) copy.delete(id);
      else copy.add(id);
      return copy;
    });

  const toggleBranch = (items: BranchAnalyte[]) =>
    setSelected((prev) => {
      const copy = new Set(prev);
      const all = items.every((row) => copy.has(row.id));
      items.forEach((row) => (all ? copy.delete(row.id) : copy.add(row.id)));
      return copy;
    });

  const save = async () => {
    if (!userId) return;
    setSaving(true);
    try {
      const ids = await setAnalystAssignments(userId, [...selected]);
      setOriginal(new Set(ids));
      setSelected(new Set(ids));
      notifySuccess('Asignaciones guardadas.');
      void loadBase();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron guardar las asignaciones.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={UserCog}
        title="Químicos"
        subtitle="Cada químico solo captura los analitos que tiene asignados en cada sucursal."
      />

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-500">Cargando…</p>
      ) : !candidates.length ? (
        <div className={qCard}>
          <EmptyState
            icon={UserCog}
            title="Nadie tiene el rol de químico"
            hint="Asigne el rol «Desempeño analítico · Químico» en Administración → Roles y permisos; después aparecerán aquí."
          />
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
          <div className={`${qCard} overflow-hidden`}>
            <div className="border-b border-slate-100 p-3">
              <div className="relative">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input className={`${aInput} pl-9`} placeholder="Buscar químico" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>
            <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
              {visibleCandidates.map((candidate) => (
                <li key={candidate.user_id}>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setUserId(candidate.user_id)}
                    className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition ${
                      candidate.user_id === userId ? 'bg-lime-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-800">{candidate.full_name}</p>
                      <p className="truncate text-xs text-slate-500">{candidate.email}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] tabular-nums text-slate-600" title="Analitos asignados">
                      {candidate.assignment_count}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${qCard} overflow-hidden`}>
            {!person ? (
              <EmptyState icon={UserCog} title="Elija un químico" hint="Verá los analitos de todas las sucursales para marcar los que captura." />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800">{person.full_name}</p>
                    <p className="text-xs text-slate-500">{selected.size} analito(s) asignado(s)</p>
                  </div>
                  <input className={aInput.replace('w-full', 'w-56')} placeholder="Filtrar analitos" value={analyteSearch} onChange={(e) => setAnalyteSearch(e.target.value)} />
                  {dirty && (
                    <>
                      <button type="button" className={aGhostButton} onClick={() => setSelected(new Set(original))} disabled={saving}>
                        Descartar
                      </button>
                      <AnalyticalPrimaryButton onClick={save} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</AnalyticalPrimaryButton>
                    </>
                  )}
                </div>
                {!byBranch.size ? (
                  <EmptyState icon={UserCog} title="No hay analitos asignados a sucursales" hint="Primero asígnelos en «Por sucursal»." />
                ) : (
                  <div className="max-h-[60vh] space-y-5 overflow-y-auto p-4">
                    {[...byBranch.entries()].map(([branchName, items]) => (
                      <div key={branchName}>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                            {branchName} · {items.filter((row) => selected.has(row.id)).length}/{items.length}
                          </span>
                          <button type="button" className="text-xs font-medium text-lime-700 hover:underline" onClick={() => toggleBranch(items)}>
                            {items.every((row) => selected.has(row.id)) ? 'Quitar todos' : 'Elegir todos'}
                          </button>
                        </div>
                        <div className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
                          {items.map((row) => (
                            <label
                              key={row.id}
                              className={`flex min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-sm transition ${
                                selected.has(row.id) ? 'border-lime-500 bg-lime-50/70 text-lime-900' : 'border-slate-200 bg-white hover:border-slate-300'
                              }`}
                              title={row.asset_label ?? undefined}
                            >
                              <AnalyticalToggle
                                label={`Asignar ${[row.analyte_name, row.asset_label, branchName].filter(Boolean).join(' · ')}`}
                                checked={selected.has(row.id)}
                                onChange={() => toggle(row.id)}
                              />
                              <span className="min-w-0">
                                <span className="block truncate">{row.analyte_name}</span>
                                <AreaTag area={row.area_name} />
                                {row.asset_label && <span className="mt-0.5 block truncate text-[11px] text-slate-500">{row.asset_label}</span>}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AnalyticalAnalystsPage;
