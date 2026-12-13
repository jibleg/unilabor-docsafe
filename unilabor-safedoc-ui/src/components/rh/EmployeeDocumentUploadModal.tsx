import { useState } from 'react';
import { Loader2, UploadCloud } from 'lucide-react';
import type { DocumentType, Employee, EmployeeDocument } from '../../types/models';
import { DateField } from '../DateField';

interface EmployeeDocumentUploadModalProps {
  isOpen: boolean;
  employee: Employee | null;
  documentType: DocumentType | null;
  currentDocument?: EmployeeDocument | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    description: string;
    issue_date: string;
    expiry_date: string;
    file: File | null;
  }) => Promise<void>;
}

export const EmployeeDocumentUploadModal = ({
  isOpen,
  employee,
  documentType,
  currentDocument,
  saving,
  onClose,
  onSubmit,
}: EmployeeDocumentUploadModalProps) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [lastSync, setLastSync] = useState<{
    doc: EmployeeDocument | null | undefined;
    type: DocumentType | null;
    open: boolean;
  }>({ doc: currentDocument, type: documentType, open: isOpen });

  // Reinicia el formulario al abrir el modal o al cambiar el documento/tipo,
  // durante el render (en lugar de un efecto que llama setState).
  if (
    lastSync.doc !== currentDocument ||
    lastSync.type !== documentType ||
    lastSync.open !== isOpen
  ) {
    setLastSync({ doc: currentDocument, type: documentType, open: isOpen });
    if (isOpen) {
      setTitle(currentDocument?.title ?? documentType?.name ?? '');
      setDescription(currentDocument?.description ?? '');
      setIssueDate(currentDocument?.issue_date ?? '');
      setExpiryDate(currentDocument?.expiry_date ?? '');
      setFile(null);
    }
  }

  if (!isOpen || !employee || !documentType) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(11,34,53,0.28)] p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-3xl border border-[rgba(15,23,42,0.1)] bg-white/95 shadow-2xl shadow-[rgba(15,23,42,0.16)]">
        <div className="border-b border-[rgba(15,23,42,0.08)] px-6 py-5">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--color-brand-500)]">
            Expediente RH
          </p>
          <h2 className="mt-2 text-xl font-bold text-[var(--color-brand-700)]">
            {currentDocument ? 'Reemplazar documento' : 'Cargar documento'}
          </h2>
          <p className="mt-1 text-sm text-[var(--unilabor-neutral)]">
            {employee.full_name} | {documentType.name}
          </p>
        </div>

        <div className="space-y-5 px-6 py-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                Título
              </label>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="w-full rounded-2xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-4 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
                placeholder="Título visible en el expediente"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                Archivo PDF
              </label>
              <label className="flex min-h-[52px] cursor-pointer items-center justify-between rounded-2xl border border-dashed border-[rgba(15,23,42,0.14)] bg-[rgba(241,245,249,0.72)] px-4 py-3 text-sm text-[var(--unilabor-ink)] transition hover:border-[var(--color-brand-300)]">
                <span className="truncate pr-3">
                  {file ? file.name : 'Selecciona el PDF del expediente'}
                </span>
                <UploadCloud size={18} className="text-[var(--color-brand-500)]" />
                <input
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
              Descripción
            </label>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              className="w-full rounded-2xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-4 py-3 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
              placeholder="Notas internas del documento RH"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                    Fecha de emisión {documentType.has_expiry ? '*' : ''}
                  </label>
              <DateField
                value={issueDate}
                onChange={(value) => setIssueDate(value)}
                inputClassName="w-full rounded-2xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-4 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
              />
            </div>
            <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                    Fecha de vencimiento {documentType.has_expiry ? '*' : ''}
                  </label>
              <DateField
                value={expiryDate}
                onChange={(value) => setExpiryDate(value)}
                disabled={!documentType.has_expiry}
                inputClassName="w-full rounded-2xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-4 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)] disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-[rgba(15,23,42,0.08)] bg-[rgba(241,245,249,0.88)] px-4 py-3 text-xs text-[var(--unilabor-neutral)]">
            {documentType.has_expiry
              ? 'Este tipo documental controla vigencia. Debes capturar fecha de emisión y fecha de vencimiento. Si cargas una nueva versión, la anterior quedará marcada como derogada dentro del expediente.'
              : 'La nueva carga sustituye la versión vigente anterior y conserva el historial dentro del expediente RH.'}
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-[rgba(15,23,42,0.08)] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-2xl border border-[rgba(15,23,42,0.12)] px-4 py-2.5 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void onSubmit({
                title,
                description,
                issue_date: issueDate,
                expiry_date: expiryDate,
                file,
              })
            }
            className="inline-flex items-center gap-2 rounded-2xl border border-[rgba(15,23,42,0.14)] bg-[color-mix(in_srgb,var(--color-brand-200)_40%,transparent)] px-4 py-2.5 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-300)_30%,transparent)] disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Guardando...
              </>
            ) : (
              <>
                <UploadCloud size={16} />
                {currentDocument ? 'Reemplazar documento' : 'Cargar documento'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
