import { AlertTriangle, CalendarDays, Eye, FileClock, FilePlus2, FileText, PencilLine, RefreshCw, Shield } from 'lucide-react';
import type { EmployeeExpedientItem } from '../../types/models';
import type { EmployeeExpedientSection, ExpedientItemStatus } from '../../types/models';

const getStatusLabel = (status: ExpedientItemStatus): string => {
  switch (status) {
    case 'uploaded':
      return 'Cargado';
    case 'valid':
      return 'Vigente';
    case 'expiring':
      return 'Por vencer';
    case 'expired':
      return 'Vencido';
    case 'missing':
    default:
      return 'Pendiente';
  }
};

const getStatusClassName = (status: ExpedientItemStatus): string => {
  switch (status) {
    case 'uploaded':
      return 'border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_36%,transparent)] text-[var(--color-brand-700)]';
    case 'valid':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'expiring':
      return 'border-amber-200 bg-amber-50 text-amber-700';
    case 'expired':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    case 'missing':
    default:
      return 'border-[rgba(151,163,172,0.28)] bg-[rgba(151,163,172,0.12)] text-[var(--color-brand-700)]';
  }
};

interface ExpedientSectionCardProps {
  section: EmployeeExpedientSection;
  /** Sin esto el expediente es de solo consulta: no se ofrece cargar ni reemplazar. */
  onUpload?: (item: EmployeeExpedientSection['items'][number]) => void;
  onView: (documentId: number) => void;
  onHistory?: (item: EmployeeExpedientSection['items'][number]) => void;
  /** Correccion de titulo/descripcion del documento vigente (solo RH; el
      portal del colaborador no lo pasa y por eso no ve el lapiz). */
  onEdit?: (item: EmployeeExpedientSection['items'][number]) => void;
}

export const ExpedientSectionCard = ({
  section,
  onUpload,
  onView,
  onHistory,
  onEdit,
}: ExpedientSectionCardProps) => {
  // Sección abierta (Constancias): lista documentos reales y ofrece "Nueva constancia"
  // con el tipo genérico de la sección; cada fila es un documento con su propia línea.
  const isOpen = Boolean(section.section.is_open);
  const openType = section.open_document_type ?? null;
  const newItem: EmployeeExpedientItem | null = openType ? { document_type: openType, current_document: null, status: 'missing' } : null;
  const countLabel = isOpen
    ? `${section.items.length} documento${section.items.length === 1 ? '' : 's'}`
    : `${section.items.length} tipo${section.items.length === 1 ? '' : 's'}`;

  return (
    <div className="overflow-hidden rounded-3xl border border-[rgba(15,23,42,0.08)] bg-white/92 shadow-xl shadow-[rgba(15,23,42,0.08)]">
      <div className="border-b border-[rgba(15,23,42,0.08)] bg-[rgba(241,245,249,0.92)] px-5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-brand-500)]">
              {section.section.code}
            </p>
            <h3 className="mt-1 text-lg font-bold text-[var(--color-brand-700)]">{section.section.name}</h3>
            <p className="mt-1 text-sm text-[var(--unilabor-neutral)]">
              {section.section.description || 'Sección documental del expediente RH.'}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <span className="rounded-full border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_34%,transparent)] px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-[var(--color-brand-700)]">
              {countLabel}
            </span>
            {newItem ? (
              <button
                type="button"
                onClick={() => onUpload?.(newItem)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-brand-700)] px-3 py-2 text-xs font-bold text-white shadow-md transition hover:opacity-90"
              >
                <FilePlus2 size={14} />
                Nueva {openType?.name.toLowerCase() ?? 'documento'}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="divide-y divide-[rgba(15,23,42,0.08)]">
        {isOpen && section.items.length === 0 ? (
          <div className="flex items-start gap-3 px-5 py-8 text-sm text-[var(--unilabor-neutral)]">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[var(--color-brand-500)]" />
            <p>
              Todavía no hay {section.section.name.toLowerCase()} en este expediente.
              {newItem ? ` Usa "Nueva ${openType?.name.toLowerCase()}" para agregar la primera con su PDF.` : ''}
            </p>
          </div>
        ) : null}
        {section.items.map((item) => (
          <div key={isOpen && item.current_document ? `doc-${item.current_document.id}` : `type-${item.document_type.id}`} className="grid gap-4 px-5 py-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(220px,0.7fr)_auto] lg:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-[var(--color-brand-700)]">
                  {isOpen && item.current_document ? item.current_document.title : item.document_type.name}
                </h4>
                <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${getStatusClassName(item.status)}`}>
                  {getStatusLabel(item.status)}
                </span>
                {isOpen && item.document_type.code ? (
                  <span className="rounded-full border border-[rgba(15,23,42,0.1)] bg-white/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                    {item.document_type.name}
                  </span>
                ) : null}
                {!isOpen && item.document_type.is_required && (
                  <span className="rounded-full border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_22%,transparent)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--color-brand-700)]">
                    Obligatorio
                  </span>
                )}
                {item.document_type.is_sensitive && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[rgba(15,23,42,0.14)] bg-[rgba(241,245,249,0.92)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--color-brand-700)]">
                    <Shield size={10} />
                    Sensible
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-[var(--unilabor-neutral)]">
                {isOpen && item.current_document
                  ? item.current_document.description || 'Sin descripción adicional.'
                  : item.document_type.description || 'Sin descripción adicional.'}
              </p>
            </div>

            <div className="rounded-2xl border border-[rgba(15,23,42,0.08)] bg-[rgba(241,245,249,0.82)] px-4 py-3 text-xs text-[var(--unilabor-neutral)]">
              {item.current_document ? (
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-[var(--color-brand-700)]">{item.current_document.title}</p>
                    {onEdit ? (
                      <button
                        type="button"
                        onClick={() => onEdit(item)}
                        title="Corregir título o descripción"
                        aria-label={`Corregir título o descripción de ${item.current_document.title}`}
                        className="shrink-0 rounded-lg border border-transparent p-1 text-[var(--color-brand-500)] transition hover:border-[rgba(15,23,42,0.12)] hover:bg-white hover:text-[var(--color-brand-700)]"
                      >
                        <PencilLine size={14} />
                      </button>
                    ) : null}
                  </div>
                  <p>Versión {item.current_document.version}</p>
                  <p>Emitido: {item.current_document.issue_date || 'Sin fecha'}</p>
                  <p>Vence: {item.current_document.expiry_date || 'No aplica'}</p>
                  <p>Cargado por: {item.current_document.uploaded_by_name || 'Sistema'}</p>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <AlertTriangle size={14} className="mt-0.5 text-[var(--color-brand-500)]" />
                  <p>Todavía no existe un PDF vigente para este tipo documental.</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              {item.current_document ? (
                <button
                  type="button"
                  onClick={() => onHistory?.(item)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[rgba(15,23,42,0.12)] bg-white/90 px-3 py-2 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]"
                >
                  <FileClock size={14} />
                  Historial
                </button>
              ) : null}
              {item.current_document ? (
                <button
                  type="button"
                  onClick={() => onView(item.current_document!.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[rgba(15,23,42,0.12)] bg-white/90 px-3 py-2 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]"
                >
                  <Eye size={14} />
                  Ver PDF
                </button>
              ) : null}
              {onUpload ? (
                <button
                  type="button"
                  onClick={() => onUpload(item)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_36%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-300)_30%,transparent)]"
                >
                  {item.current_document ? <RefreshCw size={14} /> : <FilePlus2 size={14} />}
                  {item.current_document ? 'Reemplazar' : 'Cargar'}
                </button>
              ) : null}
            </div>

            {!isOpen && item.current_document?.description ? (
              <div className="lg:col-span-3">
                <div className="rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/80 px-4 py-3 text-xs text-[var(--unilabor-neutral)]">
                  <div className="mb-1 flex items-center gap-2 font-semibold text-[var(--color-brand-700)]">
                    <FileText size={13} />
                    Descripción del documento
                  </div>
                  <p>{item.current_document.description}</p>
                </div>
              </div>
            ) : null}

            {item.current_document?.expiry_date ? (
              <div className="lg:col-span-3">
                <div className="inline-flex items-center gap-2 rounded-full border border-[rgba(15,23,42,0.08)] bg-[rgba(241,245,249,0.92)] px-3 py-1 text-[11px] font-semibold text-[var(--unilabor-neutral)]">
                  <CalendarDays size={12} />
                  Vigencia controlada para este documento
                </div>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
};
