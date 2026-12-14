import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Eye, FileCheck2, FilterX, FolderOpen, History, PauseCircle, Plus, Search } from 'lucide-react';
import { EditDocumentModal } from '../components/admin/EditDocumentModal';
import { UploadDocumentModal } from '../components/admin/UploadDocumentModalStyled';
import { useDocumentStore } from '../store/useDocumentStore';
import { useAuthStore } from '../store/useAuthStore';
import { DocumentCard } from '../components/quality/documents/DocumentCard';
import { byLastUpdate, viewerUrlFor } from '../components/quality/documents/documentDisplay';
import { SecureViewerModal } from '../components/quality/documents/SecureViewerModal';
import { QualityPageHeader, QualityPrimaryButton } from '../components/quality/ui/QualityPageHeader';
import { QualitySegmented } from '../components/quality/ui/QualitySegmented';
import { QualityStatTile } from '../components/quality/ui/QualityStatTile';
import { qCard, qChip, qGhostButton, qInput, qLabel } from '../components/quality/ui/qualityStyles';
import { confirmAction } from '../utils/confirm';
import { hasAnyRole } from '../utils/roles';
import { Pagination } from '../components/Pagination';
import type { Category, Document, DocumentStatus } from '../types/models';
import type { ListDocumentsOptions } from '../api/service';
import { fetchDocumentCategories, getApiErrorMessage, updateDocumentStatusById } from '../api/service';
import { notifyError, notifySuccess } from '../utils/notify';
import { DateField } from '../components/DateField';
import { SearchableSelect } from '../components/SearchableSelect';

interface DocumentFilterFormState {
  category_id: string;
  description: string;
  title: string;
  publish_date: string;
}

const createInitialFilterForm = (): DocumentFilterFormState => ({
  category_id: '',
  description: '',
  title: '',
  publish_date: '',
});

export const DocumentsPage = () => {
  const [selectedPdfUrl, setSelectedPdfUrl] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDocument, setEditingDocument] = useState<Document | null>(null);
  const [showAllStatuses, setShowAllStatuses] = useState(false);
  const [filterCategories, setFilterCategories] = useState<Category[]>([]);
  const [filterForm, setFilterForm] = useState<DocumentFilterFormState>(createInitialFilterForm);
  const [appliedFilters, setAppliedFilters] = useState<
    Pick<ListDocumentsOptions, 'category_id' | 'description' | 'title' | 'publish_date'>
  >({});
  const [statusUpdatingDocumentId, setStatusUpdatingDocumentId] = useState<string | number | null>(
    null,
  );
  const [page, setPage] = useState(1);
  const token = useAuthStore((state) => state.token);
  const userRole = useAuthStore((state) => state.user?.role);
  const { documents, pagination, stats, fetchDocuments, fetchStats, loading, error } =
    useDocumentStore();
  const canManageDocuments = hasAnyRole(userRole, ['ADMIN', 'EDITOR']);
  const isViewer = hasAnyRole(userRole, ['VIEWER']);

  const loadDocuments = useCallback(async () => {
    await fetchDocuments(
      {
        ...(canManageDocuments && showAllStatuses ? { includeInactive: true } : {}),
        ...appliedFilters,
      },
      { page, limit: 20 },
    );
  }, [appliedFilters, canManageDocuments, fetchDocuments, showAllStatuses, page]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    void fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    let isMounted = true;

    fetchDocumentCategories(token ?? undefined)
      .then((categories) => {
        if (!isMounted) {
          return;
        }

        setFilterCategories(categories);
      })
      .catch((requestError) => {
        if (!isMounted) {
          return;
        }

        setFilterCategories([]);
        notifyError(getApiErrorMessage(requestError, 'No se pudieron cargar las categorías de filtro'));
      });

    return () => {
      isMounted = false;
    };
  }, [token]);

  const sortedDocuments = useMemo(() => [...documents].sort(byLastUpdate), [documents]);
  const closeViewer = useCallback(() => setSelectedPdfUrl(null), []);

  // Resumen agregado del lado servidor (no se limita a la pagina visible).
  const documentSummary = stats;

  const appliedFiltersCount = useMemo(
    () =>
      [appliedFilters.category_id, appliedFilters.description, appliedFilters.title, appliedFilters.publish_date]
        .filter((value) => value !== undefined && value !== null && String(value).trim().length > 0)
        .length,
    [appliedFilters],
  );

  const hasAppliedFilters = appliedFiltersCount > 0;

  const handleView = (filename: string) => {
    const url = viewerUrlFor(filename);
    if (url) setSelectedPdfUrl(url);
  };

  const applyFilters = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const normalizedCategoryId = Number(filterForm.category_id);
    const nextFilters: Pick<
      ListDocumentsOptions,
      'category_id' | 'description' | 'title' | 'publish_date'
    > = {};

    if (Number.isFinite(normalizedCategoryId) && normalizedCategoryId > 0) {
      nextFilters.category_id = normalizedCategoryId;
    }

    const normalizedDescription = filterForm.description.trim();
    if (normalizedDescription) {
      nextFilters.description = normalizedDescription;
    }

    const normalizedTitle = filterForm.title.trim();
    if (normalizedTitle) {
      nextFilters.title = normalizedTitle;
    }

    const normalizedPublishDate = filterForm.publish_date.trim();
    if (normalizedPublishDate) {
      nextFilters.publish_date = normalizedPublishDate;
    }

    setAppliedFilters(nextFilters);
    setPage(1);
  };

  const clearFilters = () => {
    setFilterForm(createInitialFilterForm());
    setAppliedFilters({});
    setPage(1);
  };

  const handleDocumentUpdated = async ({ replacedFile }: { replacedFile: boolean }) => {
    if (replacedFile) {
      setSelectedPdfUrl(null);
    }

    setEditingDocument(null);
    await loadDocuments();
    void fetchStats();
    notifySuccess(
      replacedFile
        ? 'Documento vigente publicado correctamente. La versión anterior quedó derogada.'
        : 'Metadata del documento actualizada correctamente.',
    );
  };

  const toggleDocumentStatus = async (document: Document) => {
    if (!canManageDocuments || document.status === 'superseded') {
      return;
    }

    const nextStatus: Exclude<DocumentStatus, 'superseded'> =
      document.status === 'inactive' ? 'active' : 'inactive';

    const shouldContinue = await confirmAction(
      nextStatus === 'inactive' ? `Inactivar «${document.title}»` : `Reactivar «${document.title}»`,
      nextStatus === 'inactive'
        ? 'El documento dejará de estar vigente para los usuarios, pero se conservará en el historial.'
        : 'El documento volverá a mostrarse como vigente si las reglas del sistema lo permiten.',
      nextStatus === 'inactive' ? 'Inactivar' : 'Reactivar',
      nextStatus === 'inactive' ? 'danger' : 'primary',
    );

    if (!shouldContinue) {
      return;
    }

    setStatusUpdatingDocumentId(document.id);

    try {
      await updateDocumentStatusById(document.id, nextStatus);
      await loadDocuments();
      void fetchStats();
      notifySuccess(
        nextStatus === 'inactive'
          ? 'Documento inactivado correctamente.'
          : 'Documento reactivado correctamente.',
      );
    } catch (requestError) {
      notifyError(getApiErrorMessage(requestError, 'No se pudo actualizar el estado del documento'));
    } finally {
      setStatusUpdatingDocumentId(null);
    }
  };

  const fieldUpdater =
    (key: keyof DocumentFilterFormState) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setFilterForm((current) => ({ ...current, [key]: event.target.value }));

  return (
    <div className="space-y-6">
      <QualityPageHeader
        icon={FolderOpen}
        title={isViewer ? 'Consulta documental' : 'Repositorio de documentos'}
        subtitle={
          isViewer
            ? 'Documentos vigentes de las categorías que tienes asignadas, en modo lectura.'
            : 'Documentos vigentes, historial derogado y estado de cada versión.'
        }
        actions={
          canManageDocuments ? (
            <>
              <QualitySegmented
                ariaLabel="Documentos a mostrar"
                value={showAllStatuses ? 'all' : 'active'}
                options={[
                  { value: 'active', label: 'Vigentes', icon: FileCheck2 },
                  { value: 'all', label: 'Historial completo', icon: History },
                ]}
                onChange={(value) => {
                  setShowAllStatuses(value === 'all');
                  setPage(1);
                }}
              />
              <QualityPrimaryButton onClick={() => setIsModalOpen(true)}>
                <Plus size={17} /> Publicar documento
              </QualityPrimaryButton>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-teal-50/80 px-3 py-1.5 text-xs font-semibold text-teal-700 ring-1 ring-teal-600/15">
              <Eye size={14} /> Modo lectura
            </span>
          )
        }
      >
        {canManageDocuments && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <QualityStatTile icon={FileCheck2} label="Vigentes" value={documentSummary.active} tone="emerald" index={0} />
            <QualityStatTile icon={PauseCircle} label="Inactivos" value={documentSummary.inactive} tone="slate" index={1} />
            <QualityStatTile icon={Archive} label="Derogados" value={documentSummary.superseded} tone="amber" index={2} />
          </div>
        )}
      </QualityPageHeader>

      <form onSubmit={applyFilters} className={`${qCard} myv-rise p-4`} style={{ animationDelay: '220ms' }}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1.2fr_1.2fr_1fr_0.8fr_auto] xl:items-end">
          <div>
            <label className={qLabel} htmlFor="doc-filter-title">Título</label>
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input id="doc-filter-title" type="text" value={filterForm.title} onChange={fieldUpdater('title')} placeholder="Ej: bloqueo y etiquetado" className={`${qInput} pl-9`} />
            </div>
          </div>
          <div>
            <label className={qLabel} htmlFor="doc-filter-description">Nombre / descripción</label>
            <input id="doc-filter-description" type="text" value={filterForm.description} onChange={fieldUpdater('description')} placeholder="Ej: procedimiento vigente" className={qInput} />
          </div>
          <div>
            <label className={qLabel} htmlFor="doc-filter-category">Categoría</label>
            <SearchableSelect
              tone="quality"
              id="doc-filter-category"
              value={filterForm.category_id}
              onChange={(value) => setFilterForm((current) => ({ ...current, category_id: value }))}
              options={filterCategories.map((category) => ({ value: String(category.id), label: category.name }))}
              placeholder="Todas las categorías"
              emptyLabel="Todas las categorías"
              searchPlaceholder="Buscar categoría"
            />
          </div>
          <div>
            <label className={qLabel} htmlFor="doc-filter-date">Publicación</label>
            <DateField id="doc-filter-date" value={filterForm.publish_date} onChange={(value) => setFilterForm((current) => ({ ...current, publish_date: value }))} inputClassName={qInput} />
          </div>
          <div className="flex gap-2 md:col-span-2 xl:col-span-1">
            {hasAppliedFilters && (
              <button type="button" onClick={clearFilters} className={qGhostButton} title="Limpiar filtros">
                <FilterX size={16} />
                <span className="xl:hidden">Limpiar</span>
              </button>
            )}
            <QualityPrimaryButton type="submit" className="flex-1 xl:flex-none">
              <Search size={16} /> Buscar
            </QualityPrimaryButton>
          </div>
        </div>
        {(hasAppliedFilters || (canManageDocuments && showAllStatuses)) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
            {hasAppliedFilters && (
              <span className={`${qChip} bg-teal-50 text-teal-700 ring-1 ring-teal-600/15`}>
                {appliedFiltersCount} filtro{appliedFiltersCount === 1 ? '' : 's'} activo{appliedFiltersCount === 1 ? '' : 's'}
              </span>
            )}
            {canManageDocuments && showAllStatuses && (
              <span className={`${qChip} bg-amber-50 text-amber-700 ring-1 ring-amber-600/15`}>Incluye inactivos y derogados</span>
            )}
            {!loading && <span>{pagination.total.toLocaleString('es-MX')} documento{pagination.total === 1 ? '' : 's'}</span>}
          </div>
        )}
      </form>

      {error && <div className="rounded-2xl bg-rose-50/90 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-600/15">{error}</div>}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Cargando documentos">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className={`${qCard} h-56 animate-pulse p-5`}>
              <div className="h-10 w-10 rounded-xl bg-slate-200/70" />
              <div className="mt-5 h-3 w-1/3 rounded bg-slate-200/70" />
              <div className="mt-3 h-4 w-4/5 rounded bg-slate-200/70" />
              <div className="mt-2 h-3 w-2/3 rounded bg-slate-200/60" />
            </div>
          ))}
        </div>
      ) : sortedDocuments.length === 0 ? (
        <div className={`${qCard} myv-rise flex flex-col items-center px-6 py-14 text-center`}>
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-600 ring-1 ring-teal-600/10">
            <FolderOpen size={26} strokeWidth={1.6} />
          </span>
          <p className="mt-4 text-base font-semibold text-slate-800">
            {hasAppliedFilters
              ? 'Ningún documento coincide con los filtros.'
              : showAllStatuses
                ? 'No hay documentos en el historial.'
                : 'No hay documentos vigentes para mostrar.'}
          </p>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            {hasAppliedFilters
              ? 'Ajusta la categoría, el texto de búsqueda o la fecha de publicación.'
              : canManageDocuments
                ? 'Publica un documento o revisa el historial completo.'
                : 'Consulta más tarde o verifica que tengas categorías asignadas.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {sortedDocuments.map((doc, index) => (
            <DocumentCard
              key={doc.id}
              document={doc}
              index={index}
              canManage={canManageDocuments}
              busy={statusUpdatingDocumentId === doc.id}
              onView={() => handleView(doc.filename)}
              onEdit={() => setEditingDocument(doc)}
              onToggleStatus={() => void toggleDocumentStatus(doc)}
            />
          ))}
        </div>
      )}

      {!loading && (
        <Pagination
          tone="quality"
          page={page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          pageSize={pagination.limit}
          onPageChange={setPage}
          loading={loading}
        />
      )}

      <SecureViewerModal fileUrl={selectedPdfUrl} onClose={closeViewer} />

      {canManageDocuments && (
        <UploadDocumentModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onUploadSuccess={() => {
            void loadDocuments();
            void fetchStats();
          }}
          token={token ?? undefined}
        />
      )}

      {canManageDocuments && (
        <EditDocumentModal
          document={editingDocument}
          isOpen={editingDocument !== null}
          onClose={() => setEditingDocument(null)}
          onUpdateSuccess={handleDocumentUpdated}
          token={token ?? undefined}
        />
      )}
    </div>
  );
};
