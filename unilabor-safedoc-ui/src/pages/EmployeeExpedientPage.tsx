import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, Briefcase, Eye, FileStack, Loader2, RefreshCw, ShieldCheck, UserSquare2 } from 'lucide-react';
import { API_BASE_URL } from '../api/axios';
import {
  fetchEmployeeExpedientById,
  getApiErrorMessage,
  listEmployeeAlertsByEmployeeId,
  listEmployeeDocumentHistoryByEmployeeId,
  listEmployees,
  listRhAuditLogs,
  updateEmployeeDocumentMetadataByEmployeeId,
  uploadEmployeeDocumentByEmployeeId,
  type EmployeeDocumentPayload,
} from '../api/service';
import { PdfSafeViewer } from '../components/PdfSafeViewerSafe';
import { EmployeeAlertsSummaryPanel } from '../components/rh/EmployeeAlertsSummaryPanel';
import { EmployeeDocumentEditModal } from '../components/rh/EmployeeDocumentEditModal';
import { EmployeeDocumentHistoryModal } from '../components/rh/EmployeeDocumentHistoryModal';
import { EmployeeDocumentUploadModal } from '../components/rh/EmployeeDocumentUploadModal';
import { EmployeeInductionHistoryPanel } from '../components/rh/EmployeeInductionHistoryPanel';
import { EmployeePositionsPanel } from '../components/rh/EmployeePositionsPanel';
import { EmployeeRecentMovementsPanel } from '../components/rh/EmployeeRecentMovementsPanel';
import { ExpedientSectionCard } from '../components/rh/ExpedientSectionCard';
import { CompactListPager } from '../components/CompactListPager';
import { ExpedientTabs } from '../components/rh/ExpedientTabs';
import { sectionToTab, type ExpedientTab } from '../utils/expedientTabs';
import type {
  AuditLog,
  Employee,
  EmployeeAlert,
  EmployeeAlertsSummary,
  EmployeeDocument,
  EmployeeExpedient,
  EmployeeExpedientItem,
} from '../types/models';
import { notifyError, notifySuccess, notifyWarning } from '../utils/notify';
import { matchesSearch } from '../utils/search';

const EMPTY_ALERTS_SUMMARY: EmployeeAlertsSummary = {
  missing: 0,
  expiring: 0,
  expired: 0,
  total: 0,
};

const summaryCards = (
  summary: EmployeeExpedient['summary'],
): Array<{ label: string; value: number; accent: string }> => [
  {
    label: 'Tipos configurados',
    value: summary.total_types,
    accent: 'bg-[color-mix(in_srgb,var(--color-brand-200)_32%,transparent)] text-[var(--color-brand-700)]',
  },
  {
    label: 'Documentos cargados',
    value: summary.uploaded_types + (summary.open_documents ?? 0),
    accent: 'bg-emerald-50 text-emerald-700',
  },
  {
    label: 'Pendientes',
    value: summary.missing_types,
    accent: 'bg-[rgba(151,163,172,0.12)] text-[var(--color-brand-700)]',
  },
  {
    label: 'Por vencer / vencidos',
    value: summary.expiring_count + summary.expired_count,
    accent: 'bg-amber-50 text-amber-700',
  },
];

/** Tamaños de página del listado de colaboradores. */
const EMPLOYEE_PAGE_SIZES = [10, 20, 30];

export const EmployeeExpedientPage = () => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [loadingEmployees, setLoadingEmployees] = useState(false);
  const [loadingExpedient, setLoadingExpedient] = useState(false);
  const [query, setQuery] = useState('');
  const [listPage, setListPage] = useState(1);
  const [listPageSize, setListPageSize] = useState(EMPLOYEE_PAGE_SIZES[0]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  const [expedient, setExpedient] = useState<EmployeeExpedient | null>(null);
  const [selectedItem, setSelectedItem] = useState<EmployeeExpedientItem | null>(null);
  const [savingDocument, setSavingDocument] = useState(false);
  const [editItem, setEditItem] = useState<EmployeeExpedientItem | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [selectedPdfUrl, setSelectedPdfUrl] = useState<string | null>(null);
  const [alertsSummary, setAlertsSummary] = useState<EmployeeAlertsSummary>(EMPTY_ALERTS_SUMMARY);
  const [alerts, setAlerts] = useState<EmployeeAlert[]>([]);
  const [loadingAlerts, setLoadingAlerts] = useState(false);
  const [recentMovements, setRecentMovements] = useState<AuditLog[]>([]);
  const [loadingMovements, setLoadingMovements] = useState(false);
  const [historyItem, setHistoryItem] = useState<EmployeeExpedientItem | null>(null);
  const [historyDocuments, setHistoryDocuments] = useState<EmployeeDocument[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadEmployees = useCallback(async () => {
    setLoadingEmployees(true);
    try {
      const data = await listEmployees({ includeInactive: true });
      setEmployees(data);
      setSelectedEmployeeId((current) => current ?? data.find((employee) => employee.is_active)?.id ?? null);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron cargar los colaboradores del expediente.'));
    } finally {
      setLoadingEmployees(false);
    }
  }, []);

  const loadExpedient = useCallback(async (employeeId: number) => {
    setLoadingExpedient(true);
    try {
      const data = await fetchEmployeeExpedientById(employeeId);
      setExpedient(data);
    } catch (error) {
      setExpedient(null);
      notifyError(getApiErrorMessage(error, 'No se pudo cargar el expediente del colaborador.'));
    } finally {
      setLoadingExpedient(false);
    }
  }, []);

  const loadAlerts = useCallback(async (employeeId: number) => {
    setLoadingAlerts(true);
    try {
      const data = await listEmployeeAlertsByEmployeeId(employeeId);
      setAlertsSummary(data.summary);
      setAlerts(data.alerts);
    } catch (error) {
      setAlertsSummary(EMPTY_ALERTS_SUMMARY);
      setAlerts([]);
      notifyError(getApiErrorMessage(error, 'No se pudieron cargar las alertas del colaborador.'));
    } finally {
      setLoadingAlerts(false);
    }
  }, []);

  const loadRecentMovements = useCallback(async (employeeId: number) => {
    setLoadingMovements(true);
    try {
      const logs = await listRhAuditLogs({ employee_id: employeeId, limit: 8 });
      setRecentMovements(logs);
    } catch (error) {
      setRecentMovements([]);
      notifyError(getApiErrorMessage(error, 'No se pudieron cargar los movimientos del expediente.'));
    } finally {
      setLoadingMovements(false);
    }
  }, []);

  const loadDocumentHistory = useCallback(
    async (employeeId: number, documentTypeId: number, referenceKey?: string | null) => {
    setLoadingHistory(true);
    try {
      const documents = await listEmployeeDocumentHistoryByEmployeeId(employeeId, documentTypeId, referenceKey);
      setHistoryDocuments(documents);
    } catch (error) {
      setHistoryDocuments([]);
      notifyError(getApiErrorMessage(error, 'No se pudo cargar el historial documental RH.'));
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  useEffect(() => {
    if (!selectedEmployeeId) {
      setExpedient(null);
      setAlertsSummary(EMPTY_ALERTS_SUMMARY);
      setAlerts([]);
      setLoadingAlerts(false);
      setRecentMovements([]);
      setLoadingMovements(false);
      return;
    }

    void loadExpedient(selectedEmployeeId);
    void loadAlerts(selectedEmployeeId);
    void loadRecentMovements(selectedEmployeeId);
  }, [loadAlerts, loadExpedient, loadRecentMovements, selectedEmployeeId]);

  const filteredEmployees = useMemo(() => {
    const inScope = employees.filter((employee) => employee.is_active !== showInactive);
    if (!query.trim()) {
      return inScope;
    }

    return inScope.filter((employee) =>
      matchesSearch(query, employee.employee_code, employee.full_name, employee.email, employee.area, employee.position),
    );
  }, [employees, query, showInactive]);

  const inactiveCount = useMemo(() => employees.filter((employee) => !employee.is_active).length, [employees]);

  const toggleShowInactive = () => {
    const next = !showInactive;
    setShowInactive(next);
    setListPage(1);
    setSelectedEmployeeId(employees.find((employee) => employee.is_active !== next)?.id ?? null);
  };

  const listTotalPages = Math.max(1, Math.ceil(filteredEmployees.length / listPageSize));
  const currentListPage = Math.min(listPage, listTotalPages);
  const pagedEmployees = useMemo(
    () => filteredEmployees.slice((currentListPage - 1) * listPageSize, currentListPage * listPageSize),
    [currentListPage, filteredEmployees, listPageSize],
  );

  const currentEmployee = expedient?.employee ?? employees.find((employee) => employee.id === selectedEmployeeId) ?? null;
  const readOnly = currentEmployee?.is_active === false;

  // Pestañas del expediente: Resumen, Puestos e inducción y una por sección documental.
  const [activeTab, setActiveTab] = useState('summary');
  const expedientTabs = useMemo<ExpedientTab[]>(() => {
    const alertCount = alerts.length;
    return [
      { key: 'summary', label: 'Alertas y movimientos', icon: <Bell size={14} />, badge: alertCount ? String(alertCount) : undefined, attention: alertCount ? 'warning' : null },
      { key: 'induction', label: 'Puestos e inducción', icon: <Briefcase size={14} /> },
      ...(expedient?.sections ?? []).map(sectionToTab),
    ];
  }, [alerts, expedient]);
  const currentTab = expedientTabs.some((tab) => tab.key === activeTab) ? activeTab : 'summary';

  const handleUpload = async (payload: {
    title: string;
    description: string;
    issue_date: string;
    expiry_date: string;
    file: File | null;
  }) => {
    if (!selectedEmployeeId || !selectedItem) {
      return;
    }

    if (!payload.title.trim()) {
      notifyWarning('El titulo del documento es obligatorio.');
      return;
    }

    if (!payload.file) {
      notifyWarning('Debes seleccionar el archivo PDF del expediente.');
      return;
    }

    if (selectedItem.document_type.has_expiry) {
      if (!payload.issue_date || !payload.expiry_date) {
        notifyWarning('Las constancias requieren fecha de emision y fecha de vencimiento.');
        return;
      }

      if (new Date(payload.expiry_date).getTime() <= new Date(payload.issue_date).getTime()) {
        notifyWarning('La fecha de vencimiento debe ser posterior a la fecha de emision.');
        return;
      }
    }

    const documentPayload: EmployeeDocumentPayload = {
      document_type_id: selectedItem.document_type.id,
      title: payload.title,
      description: payload.description,
      issue_date: payload.issue_date || undefined,
      expiry_date: selectedItem.document_type.has_expiry ? payload.expiry_date || undefined : undefined,
      // Sección abierta: al reemplazar se conserva la línea del documento; nuevo = sin clave.
      reference_key: selectedItem.current_document?.reference_key ?? undefined,
      file: payload.file,
    };

    setSavingDocument(true);
    try {
      await uploadEmployeeDocumentByEmployeeId(selectedEmployeeId, documentPayload);
      notifySuccess('Documento RH cargado correctamente en el expediente.');
      setSelectedItem(null);
      await loadExpedient(selectedEmployeeId);
      await loadAlerts(selectedEmployeeId);
      await loadRecentMovements(selectedEmployeeId);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo cargar el documento RH.'));
    } finally {
      setSavingDocument(false);
    }
  };

  // Corrige solo titulo/descripcion del documento vigente (ortografia,
  // redaccion). No genera version ni toca PDF/fechas.
  const handleEditMetadata = async (payload: { title: string; description: string }) => {
    if (!selectedEmployeeId || !editItem?.current_document) {
      return;
    }

    if (!payload.title.trim()) {
      notifyWarning('El titulo del documento es obligatorio.');
      return;
    }

    setSavingEdit(true);
    try {
      await updateEmployeeDocumentMetadataByEmployeeId(selectedEmployeeId, editItem.current_document.id, payload);
      notifySuccess('Titulo y descripcion del documento actualizados.');
      setEditItem(null);
      await loadExpedient(selectedEmployeeId);
      await loadRecentMovements(selectedEmployeeId);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo actualizar el documento RH.'));
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-3xl border border-[rgba(15,23,42,0.1)] bg-[linear-gradient(135deg,#ffffff_0%,#eef5fa_56%,#dbe8f2_100%)] shadow-xl shadow-[rgba(15,23,42,0.1)]">
        <div className="bg-[radial-gradient(circle_at_top_right,rgba(124,173,211,0.22),transparent_28%)] px-6 py-7">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.22em] text-[var(--color-brand-500)]">
                Recursos Humanos
              </p>
              <h1 className="mt-2 text-3xl font-bold text-[var(--color-brand-700)]">
                Expediente del colaborador
              </h1>
              <p className="mt-2 max-w-3xl text-sm text-[var(--unilabor-neutral)]">
                Conecta la estructura documental RH con cada colaborador, permitiendo carga, reemplazo y consulta segura del PDF.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                void loadEmployees();
                if (selectedEmployeeId) {
                  void loadExpedient(selectedEmployeeId);
                  void loadAlerts(selectedEmployeeId);
                  void loadRecentMovements(selectedEmployeeId);
                }
              }}
              className="inline-flex items-center gap-2 rounded-2xl border border-[rgba(15,23,42,0.12)] bg-white/90 px-4 py-2.5 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]"
            >
              <RefreshCw size={16} className={loadingEmployees || loadingExpedient ? 'animate-spin' : ''} />
              Recargar expediente
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.6fr)]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/88 p-4 shadow-xl shadow-[rgba(15,23,42,0.08)] backdrop-blur-xl">
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setListPage(1);
              }}
              placeholder="Buscar colaborador por codigo, nombre, correo..."
              className="w-full rounded-xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-4 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
            />
            <button
              type="button"
              role="switch"
              aria-checked={showInactive}
              onClick={toggleShowInactive}
              className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-[var(--color-brand-700)]"
            >
              <span className={`relative h-4 w-7 rounded-full transition ${showInactive ? 'bg-[var(--color-brand-700)]' : 'bg-[rgba(15,23,42,0.2)]'}`}>
                <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${showInactive ? 'left-3.5' : 'left-0.5'}`} />
              </span>
              Inactivos ({inactiveCount})
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/88 shadow-xl shadow-[rgba(15,23,42,0.08)] backdrop-blur-xl">
            <div className="border-b border-[rgba(15,23,42,0.08)] bg-[rgba(241,245,249,0.96)] px-5 py-4">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                Colaboradores con expediente
              </p>
            </div>

            <div className="divide-y divide-[rgba(15,23,42,0.08)]">
              {loadingEmployees ? (
                <div className="flex items-center gap-3 px-5 py-8 text-sm text-[var(--unilabor-neutral)]">
                  <Loader2 size={16} className="animate-spin" />
                  Cargando colaboradores...
                </div>
              ) : filteredEmployees.length === 0 ? (
                <div className="px-5 py-8 text-sm text-[var(--unilabor-neutral)]">
                  No hay colaboradores para mostrar.
                </div>
              ) : (
                pagedEmployees.map((employee) => {
                  const isSelected = employee.id === selectedEmployeeId;
                  return (
                    <button
                      key={employee.id}
                      type="button"
                      onClick={() => setSelectedEmployeeId(employee.id)}
                      className={`w-full px-5 py-4 text-left transition ${
                        isSelected
                          ? 'bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]'
                          : 'hover:bg-[color-mix(in_srgb,var(--color-brand-200)_18%,transparent)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-[var(--color-brand-700)]">{employee.full_name}</p>
                          <p className="text-xs text-[var(--unilabor-neutral)]">{employee.employee_code}</p>
                          <p className="mt-1 text-xs text-[var(--unilabor-neutral)]">{employee.email}</p>
                        </div>
                        {isSelected && (
                          <span className="rounded-full border border-[rgba(15,23,42,0.14)] bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--color-brand-700)]">
                            {employee.is_active ? 'Activo' : 'Inactivo'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
            {!loadingEmployees ? (
              <CompactListPager
                page={currentListPage}
                pageSize={listPageSize}
                total={filteredEmployees.length}
                pageSizeOptions={EMPLOYEE_PAGE_SIZES}
                onPageChange={setListPage}
                sizeLabel="Colaboradores por página"
                onPageSizeChange={(size) => {
                  setListPageSize(size);
                  setListPage(1);
                }}
              />
            ) : null}
          </div>
        </div>

        <div className="space-y-6">
          {loadingExpedient ? (
            <div className="rounded-3xl border border-[rgba(15,23,42,0.08)] bg-white/92 p-10 text-center shadow-xl shadow-[rgba(15,23,42,0.08)]">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] text-[var(--color-brand-700)]">
                <Loader2 size={24} className="animate-spin" />
              </div>
              <p className="mt-4 text-sm text-[var(--unilabor-neutral)]">Cargando estructura del expediente...</p>
            </div>
          ) : expedient && currentEmployee ? (
            <>
              <div className="rounded-3xl border border-[rgba(15,23,42,0.08)] bg-white/92 p-6 shadow-xl shadow-[rgba(15,23,42,0.08)]">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                  <div>
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--color-brand-200)_32%,transparent)] text-[var(--color-brand-700)]">
                        <UserSquare2 size={22} />
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--color-brand-500)]">
                          Expediente activo
                        </p>
                        <h2 className="text-2xl font-bold text-[var(--color-brand-700)]">{currentEmployee.full_name}</h2>
                      </div>
                    </div>
                    <p className="mt-3 text-sm text-[var(--unilabor-neutral)]">
                      {currentEmployee.employee_code} | {currentEmployee.area || 'Sin area'} | {currentEmployee.position || 'Sin puesto'}
                    </p>
                    <p className="mt-1 text-sm text-[var(--unilabor-neutral)]">{currentEmployee.email}</p>
                  </div>

                  <div className="rounded-2xl border border-[rgba(15,23,42,0.08)] bg-[rgba(241,245,249,0.88)] px-4 py-3 text-sm text-[var(--color-brand-700)]">
                    <div className="flex items-center gap-2 font-semibold">
                      <ShieldCheck size={16} />
                      Visor protegido RH
                    </div>
                    <p className="mt-1 text-xs text-[var(--unilabor-neutral)]">
                      Los documentos del expediente usan el mismo esquema de visualizacion segura PDF.
                    </p>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                  {summaryCards(expedient.summary).map((card) => (
                    <div key={card.label} className="rounded-2xl border border-[rgba(15,23,42,0.08)] bg-[rgba(248,250,252,0.92)] p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">{card.label}</p>
                      <div className="mt-3 flex items-end justify-between gap-3">
                        <p className="text-3xl font-bold text-[var(--color-brand-700)]">{card.value}</p>
                        <span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wide ${card.accent}`}>
                          {card.label === 'Tipos configurados'
                            ? `${expedient.summary.completion_percent}% avance`
                            : 'RH'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {readOnly ? (
                <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
                  Colaborador inactivo: expediente solo de consulta.
                </p>
              ) : null}

              <ExpedientTabs tabs={expedientTabs} active={currentTab} onChange={setActiveTab} />

              {/* Los paneles se mantienen montados y solo se ocultan: no se recargan al cambiar de pestaña. */}
              <div className={currentTab === 'summary' ? 'space-y-6' : 'hidden'} role="tabpanel">
                <EmployeeAlertsSummaryPanel
                  title="Alertas del colaborador seleccionado"
                  summary={alertsSummary}
                  alerts={alerts}
                  loading={loadingAlerts}
                />
                <EmployeeRecentMovementsPanel logs={recentMovements} loading={loadingMovements} />
              </div>

              <div className={currentTab === 'induction' ? 'space-y-6' : 'hidden'} role="tabpanel">
                {selectedEmployeeId ? <EmployeePositionsPanel employeeId={selectedEmployeeId} readOnly={readOnly} /> : null}
                {selectedEmployeeId ? <EmployeeInductionHistoryPanel employeeId={selectedEmployeeId} readOnly={readOnly} /> : null}
              </div>

              {expedient.sections.map((section) =>
                currentTab === `section-${section.section.id}` ? (
                  <div key={section.section.id} role="tabpanel">
                    <ExpedientSectionCard
                      section={section}
                      {...(readOnly ? {} : { onUpload: (item: EmployeeExpedientItem) => setSelectedItem(item), onEdit: (item: EmployeeExpedientItem) => setEditItem(item) })}
                      onHistory={(item) => {
                        setHistoryItem(item);
                        void loadDocumentHistory(
                          currentEmployee.id,
                          item.document_type.id,
                          item.current_document?.reference_key,
                        );
                      }}
                      onView={(documentId) =>
                        setSelectedPdfUrl(`${API_BASE_URL}/rh/documents/${documentId}/view`)
                      }
                    />
                  </div>
                ) : null,
              )}
            </>
          ) : (
            <div className="rounded-3xl border border-dashed border-[rgba(15,23,42,0.14)] bg-white/88 p-10 text-center shadow-xl shadow-[rgba(15,23,42,0.08)]">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] text-[var(--color-brand-700)]">
                <FileStack size={24} />
              </div>
              <p className="mt-4 text-base font-semibold text-[var(--color-brand-700)]">
                Selecciona un colaborador para abrir su expediente
              </p>
              <p className="mt-2 text-sm text-[var(--unilabor-neutral)]">
                Aqui podras revisar tipos documentales, cargar PDFs y visualizar la version vigente de cada documento RH.
              </p>
            </div>
          )}
        </div>
      </div>

      <EmployeeDocumentUploadModal
        isOpen={selectedItem !== null && currentEmployee !== null}
        employee={currentEmployee}
        documentType={selectedItem?.document_type ?? null}
        currentDocument={selectedItem?.current_document ?? null}
        saving={savingDocument}
        onClose={() => setSelectedItem(null)}
        onSubmit={handleUpload}
      />

      <EmployeeDocumentEditModal
        isOpen={editItem !== null && currentEmployee !== null}
        employee={currentEmployee}
        documentType={editItem?.document_type ?? null}
        document={editItem?.current_document ?? null}
        saving={savingEdit}
        onClose={() => setEditItem(null)}
        onSubmit={handleEditMetadata}
      />

      <EmployeeDocumentHistoryModal
        isOpen={historyItem !== null}
        documentType={historyItem?.document_type ?? null}
        documents={historyDocuments}
        loading={loadingHistory}
        onClose={() => {
          setHistoryItem(null);
          setHistoryDocuments([]);
        }}
      />

      {selectedPdfUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(11,34,53,0.28)] p-4 backdrop-blur-sm">
          <div className="w-full max-w-5xl overflow-hidden rounded-3xl border border-[rgba(15,23,42,0.08)] bg-white/95 shadow-2xl shadow-[rgba(15,23,42,0.16)]">
            <div className="flex items-center justify-between border-b border-[rgba(15,23,42,0.08)] bg-white/96 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--color-brand-700)]">
                <Eye size={16} />
                VISOR SEGURO RH
              </div>
              <button
                type="button"
                onClick={() => setSelectedPdfUrl(null)}
                className="rounded-full px-3 py-1.5 text-sm text-[var(--unilabor-neutral)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] hover:text-[var(--color-brand-700)]"
              >
                Cerrar
              </button>
            </div>
            <PdfSafeViewer key={selectedPdfUrl} fileUrl={selectedPdfUrl} />
          </div>
        </div>
      )}
    </div>
  );
};
