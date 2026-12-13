import { useCallback, useEffect, useMemo, useState } from 'react';
import { Briefcase, ClipboardPen, FileSignature, FileText, GraduationCap, ListChecks, Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { useSearchParams } from 'react-router-dom';
import {
  addPositionCompetency,
  addPositionDocument,
  createPosition,
  deletePosition,
  deletePositionCompetency,
  listPositions,
  removePositionDocument,
  updatePositionCompetency,
  type DocumentSearchResult,
} from '../api/service.api-rh-position';
import { CompactListPager } from '../components/CompactListPager';
import { DocumentSearchPicker } from '../components/rh/DocumentSearchPicker';
import { ExpedientTabs } from '../components/rh/ExpedientTabs';
import { PositionTrainingCoursesPanel } from '../components/rh/PositionTrainingCoursesPanel';
import { PositionOrgLevelSelect } from '../components/rh/PositionOrgLevelSelect';
import { PositionProcessAreaSelect } from '../components/rh/PositionProcessAreaSelect';
import { PositionSupervisionItemsPanel } from '../components/rh/supervision/PositionSupervisionItemsPanel';
import { PositionAssignmentAuthorizationsPanel } from '../components/rh/assignment-letter/PositionAssignmentAuthorizationsPanel';
import { getApiErrorMessage } from '../api/service.parsers';
import { confirmAction } from '../utils/confirm';
import type { RhPosition } from '../types/models';
import type { ExpedientTab } from '../utils/expedientTabs';
import { matchesSearch } from '../utils/search';

const cardClass = 'rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/90 p-5 shadow-xl shadow-[rgba(15,23,42,0.08)]';
const inputClass =
  'w-full rounded-xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-3 py-2 text-sm text-[var(--unilabor-ink)] outline-none focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]';
const buttonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_40%,transparent)] px-3 py-2 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-300)_30%,transparent)] disabled:cursor-not-allowed disabled:opacity-50';

/** Tamaños de página del listado de puestos y de sus documentos obligatorios. */
const POSITION_PAGE_SIZES = [10, 20, 30];

/** Método de evaluación de la competencia (REH-REG-003, sección 3). */
const COMPETENCY_METHOD_LABELS: Record<string, string> = {
  OD: 'Observación directa',
  RR: 'Revisión de registro',
  ES: 'Examen escrito',
  EP: 'Examen práctico',
  SI: 'Simulación',
};

type PositionTabKey = 'competencies' | 'documents' | 'courses' | 'supervision' | 'assignment';

export const RhPositionsPage = () => {
  const [positions, setPositions] = useState<RhPosition[]>([]);
  const [loading, setLoading] = useState(true);
  // ?position=ID abre directamente ese puesto (p. ej. desde el aviso de la evaluación de competencia).
  const [searchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<number | null>(() => Number(searchParams.get('position')) || null);
  // Pestaña activa del puesto; se conserva al cambiar de puesto para comparar la misma sección.
  // ?focus=courses (aviso de la evaluación de competencia) abre directo la de capacitaciones.
  const [activeTab, setActiveTab] = useState<PositionTabKey>(() =>
    searchParams.get('focus') === 'courses' ? 'courses' : 'competencies',
  );

  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  const [competencyText, setCompetencyText] = useState('');
  const [competencyCriticality, setCompetencyCriticality] = useState<'A' | 'M' | 'B'>('M');
  const [updatingCompetencyId, setUpdatingCompetencyId] = useState<number | null>(null);
  const [savingCompetency, setSavingCompetency] = useState(false);


  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPositions(await listPositions(true));
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudieron cargar los puestos.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedPosition = positions.find((position) => position.id === selectedId) ?? null;

  const [positionQuery, setPositionQuery] = useState('');
  // null = página automática: la que contiene el puesto seleccionado (p. ej. al llegar con ?position=ID).
  const [listPage, setListPage] = useState<number | null>(null);
  const [listPageSize, setListPageSize] = useState(POSITION_PAGE_SIZES[0]);

  // Listado A-Z con filtro por nombre o código (insensible a acentos).
  const visiblePositions = useMemo(() => {
    return positions
      .filter((position) => matchesSearch(positionQuery, position.name, position.code))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [positions, positionQuery]);

  const listTotalPages = Math.max(1, Math.ceil(visiblePositions.length / listPageSize));
  const selectedIndex = visiblePositions.findIndex((position) => position.id === selectedId);
  const autoListPage = selectedIndex >= 0 ? Math.floor(selectedIndex / listPageSize) + 1 : 1;
  const currentListPage = Math.min(listPage ?? autoListPage, listTotalPages);
  const pagedPositions = visiblePositions.slice((currentListPage - 1) * listPageSize, currentListPage * listPageSize);

  // Documentos obligatorios paginados (hay puestos con más de 200).
  const [docPage, setDocPage] = useState(1);
  const [docPageSize, setDocPageSize] = useState(POSITION_PAGE_SIZES[0]);
  const positionDocuments = selectedPosition?.documents ?? [];
  const docTotalPages = Math.max(1, Math.ceil(positionDocuments.length / docPageSize));
  const currentDocPage = Math.min(docPage, docTotalPages);
  const pagedDocuments = positionDocuments.slice((currentDocPage - 1) * docPageSize, currentDocPage * docPageSize);

  const selectPosition = (positionId: number) => {
    setSelectedId(positionId);
    setDocPage(1);
  };

  // Competencias del puesto seleccionado en orden A-Z (pedido del usuario;
  // el orden del manual sigue guardado en sort_order por si se quiere volver).
  const sortedCompetencies = useMemo(
    () =>
      selectedPosition
        ? [...selectedPosition.competencies].sort((a, b) =>
            a.competency_text.localeCompare(b.competency_text, 'es'),
          )
        : [],
    [selectedPosition],
  );

  const positionTabs = useMemo<ExpedientTab[]>(() => {
    if (!selectedPosition) return [];
    return [
      {
        key: 'competencies',
        label: 'Competencias técnicas',
        icon: <ListChecks size={14} />,
        badge: String(selectedPosition.competencies.length),
      },
      {
        key: 'documents',
        label: 'Documentos obligatorios',
        icon: <FileText size={14} />,
        badge: String(selectedPosition.documents.length),
      },
      { key: 'courses', label: 'Capacitaciones del puesto', icon: <GraduationCap size={14} /> },
      { key: 'supervision', label: 'Supervisión', icon: <ClipboardPen size={14} /> },
      { key: 'assignment', label: 'Carta de asignación', icon: <FileSignature size={14} /> },
    ];
  }, [selectedPosition]);

  const handleCreatePosition = async () => {
    if (!newCode.trim() || !newName.trim()) {
      toast.warning('Captura código y nombre del puesto.');
      return;
    }
    setCreating(true);
    try {
      const created = await createPosition({ code: newCode.trim(), name: newName.trim() });
      setNewCode('');
      setNewName('');
      toast.success('Puesto creado correctamente.');
      await load();
      selectPosition(created.id);
      setListPage(null);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo crear el puesto.'));
    } finally {
      setCreating(false);
    }
  };

  const handleDeletePosition = async (position: RhPosition) => {
    const confirmed = await confirmAction(
      'Eliminar puesto',
      `¿Eliminar el puesto "${position.name}"? Esta acción no se puede deshacer.`,
      'Eliminar',
      'danger',
    );
    if (!confirmed) return;
    try {
      await deletePosition(position.id);
      toast.success('Puesto eliminado correctamente.');
      if (selectedId === position.id) setSelectedId(null);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo eliminar el puesto.'));
    }
  };

  const handleAddCompetency = async () => {
    if (!selectedPosition || !competencyText.trim()) {
      toast.warning('Captura el texto de la competencia.');
      return;
    }
    setSavingCompetency(true);
    try {
      await addPositionCompetency(selectedPosition.id, competencyText.trim(), 0, competencyCriticality);
      setCompetencyText('');
      setCompetencyCriticality('M');
      toast.success('Competencia agregada correctamente.');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo agregar la competencia.'));
    } finally {
      setSavingCompetency(false);
    }
  };

  const handleChangeCriticality = async (competencyId: number, criticality: 'A' | 'M' | 'B') => {
    setUpdatingCompetencyId(competencyId);
    try {
      await updatePositionCompetency(competencyId, { criticality });
      toast.success('Criticidad actualizada correctamente.');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo actualizar la criticidad.'));
    } finally {
      setUpdatingCompetencyId(null);
    }
  };

  const handleDeleteCompetency = async (competencyId: number) => {
    try {
      await deletePositionCompetency(competencyId);
      toast.success('Competencia eliminada correctamente.');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo eliminar la competencia.'));
    }
  };

  const handleAddDocument = async (document: DocumentSearchResult) => {
    if (!selectedPosition) return;
    try {
      await addPositionDocument(selectedPosition.id, document.id);
      toast.success('Documento agregado al puesto correctamente.');
      await load();
      // El nuevo queda al final: ir a la última página para verlo (se ajusta al total).
      setDocPage(Number.MAX_SAFE_INTEGER);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo agregar el documento.'));
    }
  };

  const handleRemoveDocument = async (positionDocumentId: number) => {
    try {
      await removePositionDocument(positionDocumentId);
      toast.success('Documento quitado del puesto correctamente.');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo quitar el documento.'));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.22em] text-[var(--color-brand-500)]">
          Inducción por puesto
        </p>
        <h1 className="mt-2 text-3xl font-bold text-[var(--color-brand-700)]">Catálogo de puestos</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--unilabor-neutral)]">
          Nombre, documentos obligatorios y competencias técnicas por puesto/categoría (REH-MAN-001).
          Base para las Fases 5-7 de inducción.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(280px,0.4fr)_minmax(0,1fr)]">
        <section className={cardClass}>
          <div className="mb-4 flex items-center gap-3">
            <Briefcase size={20} className="text-[var(--color-brand-700)]" />
            <h2 className="text-lg font-bold text-[var(--color-brand-700)]">Puestos</h2>
          </div>

          <div className="mb-4 space-y-2 rounded-xl border border-dashed border-[rgba(15,23,42,0.14)] p-3">
            <input value={newCode} onChange={(event) => setNewCode(event.target.value)} placeholder="Código" className={inputClass} />
            <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Nombre del puesto" className={inputClass} />
            <button type="button" onClick={() => void handleCreatePosition()} disabled={creating} className={`${buttonClass} w-full`}>
              {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              Nuevo puesto
            </button>
          </div>

          <div className="relative mb-3">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--unilabor-neutral)]" />
            <input
              value={positionQuery}
              onChange={(event) => {
                setPositionQuery(event.target.value);
                setListPage(1);
              }}
              placeholder="Buscar puesto por nombre o código..."
              className={`${inputClass} pl-9`}
            />
          </div>

          {loading ? (
            <p className="text-sm text-[var(--unilabor-neutral)]">Cargando...</p>
          ) : visiblePositions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[rgba(15,23,42,0.14)] p-4 text-sm text-[var(--unilabor-neutral)]">
              {positions.length === 0 ? 'Sin puestos registrados todavía.' : 'Ningún puesto coincide con la búsqueda.'}
            </p>
          ) : (
            <div className="space-y-2">
              {pagedPositions.map((position) => (
                <div
                  key={position.id}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 transition ${
                    selectedId === position.id
                      ? 'border-[rgba(15,23,42,0.16)] bg-[color-mix(in_srgb,var(--color-brand-200)_34%,transparent)]'
                      : 'border-[rgba(15,23,42,0.08)] bg-[rgba(248,250,252,0.96)] hover:bg-[color-mix(in_srgb,var(--color-brand-200)_20%,transparent)]'
                  }`}
                >
                  <button type="button" onClick={() => selectPosition(position.id)} className="flex-1 text-left">
                    <p className="text-sm font-bold text-[var(--color-brand-700)]">{position.name}</p>
                    <p className="text-xs text-[var(--unilabor-neutral)]">
                      {position.code}
                      {position.process_area_name ? ` · ${position.process_area_name}` : ' · sin área'}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeletePosition(position)}
                    className="rounded-lg p-1.5 text-rose-500 transition hover:bg-rose-500/10"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {!loading ? (
            <div className="-mx-5 -mb-5 mt-4 overflow-hidden rounded-b-2xl">
              <CompactListPager
                page={currentListPage}
                pageSize={listPageSize}
                total={visiblePositions.length}
                pageSizeOptions={POSITION_PAGE_SIZES}
                onPageChange={setListPage}
                sizeLabel="Puestos por página"
                onPageSizeChange={(size) => {
                  setListPageSize(size);
                  setListPage(null);
                }}
              />
            </div>
          ) : null}
        </section>

        <section className={cardClass}>
          {!selectedPosition ? (
            <p className="rounded-xl border border-dashed border-[rgba(15,23,42,0.14)] p-6 text-center text-sm text-[var(--unilabor-neutral)]">
              Selecciona un puesto para ver sus competencias y documentos obligatorios.
            </p>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[var(--color-brand-700)]">{selectedPosition.name}</h2>
                  <p className="text-xs text-[var(--unilabor-neutral)]">{selectedPosition.code}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <PositionOrgLevelSelect
                    position={selectedPosition}
                    onSaved={(updated) => setPositions((current) => current.map((item) => (item.id === updated.id ? updated : item)))}
                  />
                  <PositionProcessAreaSelect
                    position={selectedPosition}
                    onSaved={(updated) => setPositions((current) => current.map((item) => (item.id === updated.id ? updated : item)))}
                  />
                </div>
              </div>

              <ExpedientTabs
                tabs={positionTabs}
                active={activeTab}
                onChange={(key) => setActiveTab(key as PositionTabKey)}
                ariaLabel="Secciones del puesto"
              />

              {activeTab === 'competencies' ? (
                <div>
                  <h3 className="mb-2 text-sm font-bold text-[var(--color-brand-700)]">
                    Competencias técnicas ({selectedPosition.competencies.length})
                  </h3>
                  <div className="space-y-1.5">
                    {sortedCompetencies.map((competency) => (
                      <div
                        key={competency.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[rgba(15,23,42,0.08)] bg-[rgba(248,250,252,0.96)] px-3 py-1.5 text-sm"
                      >
                        <span className="min-w-0 text-[var(--unilabor-ink)]">
                          {competency.competency_text}
                          {competency.method || competency.evidence_guide ? (
                            <span className="mt-0.5 block text-xs text-[var(--unilabor-neutral)]">
                              {competency.method ? <span className="font-semibold">{COMPETENCY_METHOD_LABELS[competency.method] ?? competency.method}</span> : null}
                              {competency.method && competency.evidence_guide ? ' · ' : null}
                              {competency.evidence_guide}
                            </span>
                          ) : null}
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                          <select
                            value={competency.criticality}
                            onChange={(event) => void handleChangeCriticality(competency.id, event.target.value as 'A' | 'M' | 'B')}
                            disabled={updatingCompetencyId === competency.id}
                            className={`cursor-pointer rounded-full border-0 px-2 py-0.5 text-[10px] font-bold outline-none disabled:opacity-60 ${
                              competency.criticality === 'A'
                                ? 'bg-rose-50 text-rose-700'
                                : competency.criticality === 'B'
                                  ? 'bg-[rgba(151,163,172,0.14)] text-[var(--unilabor-neutral)]'
                                  : 'bg-amber-50 text-amber-700'
                            }`}
                            title="Cambiar criticidad (pondera la Evaluación de competencia REH-REG-003)"
                            aria-label="Criticidad de la competencia"
                          >
                            <option value="A">Alta (5)</option>
                            <option value="M">Media (3)</option>
                            <option value="B">Baja (1)</option>
                          </select>
                          <button type="button" onClick={() => void handleDeleteCompetency(competency.id)} className="text-rose-500 hover:text-rose-700">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <input
                      value={competencyText}
                      onChange={(event) => setCompetencyText(event.target.value)}
                      placeholder="Ej. Manejo de espectrofotómetro"
                      className={`${inputClass} min-w-55 flex-1`}
                    />
                    <select
                      value={competencyCriticality}
                      onChange={(event) => setCompetencyCriticality(event.target.value as 'A' | 'M' | 'B')}
                      className={`${inputClass} w-40 shrink-0`}
                      title="Criticidad de la competencia"
                    >
                      <option value="A">A — Alta (5)</option>
                      <option value="M">M — Media (3)</option>
                      <option value="B">B — Baja (1)</option>
                    </select>
                    <button type="button" onClick={() => void handleAddCompetency()} disabled={savingCompetency} className={`${buttonClass} shrink-0`}>
                      {savingCompetency ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                    </button>
                  </div>
                </div>
              ) : null}

              {activeTab === 'documents' ? (
                <div>
                  <h3 className="mb-2 text-sm font-bold text-[var(--color-brand-700)]">
                    Documentos obligatorios ({selectedPosition.documents.length})
                  </h3>
                  <div className="space-y-1.5">
                    {pagedDocuments.map((document) => (
                      <div
                        key={document.id}
                        className="flex items-center justify-between rounded-lg border border-[rgba(15,23,42,0.08)] bg-[rgba(248,250,252,0.96)] px-3 py-1.5 text-sm"
                      >
                        <span className="inline-flex items-center gap-2 text-[var(--unilabor-ink)]">
                          <FileText size={14} className="text-[var(--color-brand-500)]" />
                          {document.code ? `${document.code} — ` : ''}
                          {document.title}
                        </span>
                        <button type="button" onClick={() => void handleRemoveDocument(document.id)} className="text-rose-500 hover:text-rose-700">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                  {positionDocuments.length > 0 ? (
                    <div className="mt-2 overflow-hidden rounded-xl border border-[rgba(15,23,42,0.08)]">
                      <CompactListPager
                        page={currentDocPage}
                        pageSize={docPageSize}
                        total={positionDocuments.length}
                        pageSizeOptions={POSITION_PAGE_SIZES}
                        onPageChange={setDocPage}
                        sizeLabel="Documentos por página"
                        onPageSizeChange={(size) => {
                          setDocPageSize(size);
                          setDocPage(1);
                        }}
                      />
                    </div>
                  ) : null}
                  <div className="mt-2">
                    <DocumentSearchPicker
                      excludeIds={selectedPosition.documents.map((document) => document.document_id)}
                      onPick={handleAddDocument}
                    />
                  </div>
                </div>
              ) : null}

              {activeTab === 'courses' ? (
                <PositionTrainingCoursesPanel
                  key={selectedPosition.id}
                  positionId={selectedPosition.id}
                  positionName={selectedPosition.name}
                  focus={searchParams.get('focus') === 'courses' && Number(searchParams.get('position')) === selectedPosition.id}
                />
              ) : null}

              {activeTab === 'assignment' ? (
                <PositionAssignmentAuthorizationsPanel key={selectedPosition.id} positionId={selectedPosition.id} positionName={selectedPosition.name} />
              ) : null}
              {activeTab === 'supervision' ? (
                <PositionSupervisionItemsPanel key={selectedPosition.id} positionId={selectedPosition.id} positionName={selectedPosition.name} />
              ) : null}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
