import { useMemo, useRef, useState } from 'react';
import { FileText, Loader2, Lock, PencilLine, Trash2, Upload, Eye } from 'lucide-react';
import type { HelpdeskAssetDocument, HelpdeskCatalogs, HelpdeskLifecycleEvent } from '../../types/models';
import { SearchableSelect } from '../SearchableSelect';

interface AssetEvidencePanelProps {
  documents: HelpdeskAssetDocument[];
  catalogs: HelpdeskCatalogs;
  events: HelpdeskLifecycleEvent[];
  uploading: boolean;
  onUpload: (file: File, fields: { title: string; document_kind_id?: number | null; lifecycle_event_id?: number | null }) => void;
  onView: (documentId: number) => void;
  /** Editar/dar de baja una evidencia cargada a mano (las protegidas muestran candado). */
  onEdit?: (document: HelpdeskAssetDocument) => void;
  onDelete?: (document: HelpdeskAssetDocument) => void;
}

const inputClass =
  'w-full rounded-xl border border-[rgba(15,23,42,0.14)] bg-white px-3 py-2 text-sm text-[var(--unilabor-ink)] outline-none focus:border-[var(--color-brand-300)]';
const labelClass = 'mb-1 block text-xs font-semibold text-[var(--unilabor-neutral)]';

export const AssetEvidencePanel = ({
  documents,
  catalogs,
  events,
  uploading,
  onUpload,
  onView,
  onEdit,
  onDelete,
}: AssetEvidencePanelProps) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [kindId, setKindId] = useState<number | ''>('');
  const [eventId, setEventId] = useState<number | ''>('');
  const [file, setFile] = useState<File | null>(null);

  // La lista de eventos puede ser extensa: se usa un dropdown con buscador.
  const eventOptions = useMemo(
    () => [
      { value: '', label: 'Sin evento' },
      ...events.map((ev) => ({
        value: String(ev.id),
        label: `${ev.event_code} — ${ev.title}`,
        hint: ev.event_type?.name ?? undefined,
      })),
    ],
    [events],
  );

  const submit = () => {
    if (!file || !title.trim()) {
      return;
    }
    onUpload(file, {
      title: title.trim(),
      document_kind_id: kindId ? Number(kindId) : null,
      lifecycle_event_id: eventId ? Number(eventId) : null,
    });
    setTitle('');
    setKindId('');
    setEventId('');
    setFile(null);
    if (fileRef.current) {
      fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[rgba(15,23,42,0.1)] bg-[rgba(248,250,252,0.96)] p-4">
        <p className="mb-3 text-sm font-bold text-[var(--color-brand-700)]">Cargar evidencia (PDF)</p>
        <div className="space-y-3">
          <div>
            <label className={labelClass}>Titulo del documento *</label>
            <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej. Factura de compra, Manual de usuario..." />
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className={labelClass}>Tipo de documento</label>
              <SearchableSelect
                value={kindId === '' ? '' : String(kindId)}
                onChange={(value) => setKindId(value ? Number(value) : '')}
                options={catalogs.document_kinds.map((k) => ({ value: String(k.id), label: k.name }))}
                placeholder="Sin clasificar"
                emptyLabel="Sin clasificar"
                searchPlaceholder="Buscar tipo de documento"
              />
            </div>
            <div>
              <label className={labelClass}>Asociar a evento (opcional)</label>
              <SearchableSelect
                value={eventId ? String(eventId) : ''}
                onChange={(value) => setEventId(value ? Number(value) : '')}
                options={eventOptions}
                placeholder="Sin evento"
                emptyLabel="Sin evento"
                searchPlaceholder="Buscar evento por folio o título..."
              />
            </div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-[var(--unilabor-neutral)] file:mr-3 file:rounded-lg file:border-0 file:bg-[color-mix(in_srgb,var(--color-brand-200)_50%,transparent)] file:px-3 file:py-2 file:text-sm file:font-semibold file:text-[var(--color-brand-700)]"
          />
          <button
            type="button"
            onClick={submit}
            disabled={uploading || !file || !title.trim()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-brand-700)] px-3 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
          >
            {uploading ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
            Subir evidencia
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-bold text-[var(--color-brand-700)]">Evidencias del equipo ({documents.length})</p>
        {documents.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[rgba(15,23,42,0.14)] p-4 text-sm text-[var(--unilabor-neutral)]">
            Sin evidencias cargadas todavia.
          </p>
        ) : (
          documents.map((doc) => (
            <div key={doc.id} className="flex items-center justify-between gap-3 rounded-xl border border-[rgba(15,23,42,0.08)] bg-white px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <FileText size={18} className="shrink-0 text-[var(--color-brand-700)]" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--unilabor-ink)]">{doc.title}</p>
                  <p className="truncate text-xs text-[var(--unilabor-neutral)]">
                    {doc.document_kind_name ?? 'Sin clasificar'}{doc.version > 1 ? ` · v${doc.version}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onView(doc.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(15,23,42,0.14)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_30%,transparent)]"
                >
                  <Eye size={14} /> Ver
                </button>
                {onEdit || onDelete ? (
                  doc.is_protected ? (
                    <span
                      className="inline-flex items-center rounded-lg border border-transparent p-1.5 text-[var(--unilabor-neutral)]"
                      title="Evidencia generada por el sistema: no se edita ni se da de baja"
                      aria-label="Evidencia protegida"
                    >
                      <Lock size={14} />
                    </span>
                  ) : (
                    <>
                      {onEdit ? (
                        <button
                          type="button"
                          onClick={() => onEdit(doc)}
                          title="Editar datos de la evidencia"
                          aria-label={`Editar evidencia ${doc.title}`}
                          className="rounded-lg border border-transparent p-1.5 text-[var(--color-brand-500)] transition hover:border-[rgba(15,23,42,0.12)] hover:text-[var(--color-brand-700)]"
                        >
                          <PencilLine size={14} />
                        </button>
                      ) : null}
                      {onDelete ? (
                        <button
                          type="button"
                          onClick={() => onDelete(doc)}
                          title="Dar de baja la evidencia"
                          aria-label={`Dar de baja evidencia ${doc.title}`}
                          className="rounded-lg border border-transparent p-1.5 text-[#b02a2a] transition hover:border-[rgba(176,42,42,0.25)] hover:bg-[rgba(190,40,40,0.08)]"
                        >
                          <Trash2 size={14} />
                        </button>
                      ) : null}
                    </>
                  )
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
