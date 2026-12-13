import { useState } from 'react';
import { FileCheck2, Loader2, PencilLine, UploadCloud } from 'lucide-react';
import type { ProviderDocument, ProviderDocumentCategory, ProviderSummary } from '../../types/models';
import { DateField } from '../DateField';

export interface ProviderDocumentUploadSubmitPayload {
  category_id: number;
  title: string;
  description: string;
  document_date: string;
  effective_from: string;
  expiry_date: string;
  file: File | null;
}

interface ProviderDocumentUploadModalProps {
  isOpen: boolean;
  provider: ProviderSummary | null;
  categories: ProviderDocumentCategory[];
  currentDocument?: ProviderDocument | null;
  /** 'edit' = corregir datos del documento vigente sin cambiar el PDF ni el histórico. */
  mode?: 'create' | 'replace' | 'edit';
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: ProviderDocumentUploadSubmitPayload) => Promise<void>;
}

export const ProviderDocumentUploadModal = ({
  isOpen,
  provider,
  categories,
  currentDocument,
  mode,
  saving,
  onClose,
  onSubmit,
}: ProviderDocumentUploadModalProps) => {
  const resolvedMode: 'create' | 'replace' | 'edit' = mode ?? (currentDocument ? 'replace' : 'create');
  const isEdit = resolvedMode === 'edit';
  const isReplace = resolvedMode === 'replace';
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [documentDate, setDocumentDate] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [lastSync, setLastSync] = useState<{
    doc: ProviderDocument | null | undefined;
    open: boolean;
    mode: string;
  }>({ doc: currentDocument, open: isOpen, mode: resolvedMode });

  // Reinicia el formulario al abrir el modal o al cambiar de documento,
  // durante el render (en vez de un efecto que llama setState).
  if (lastSync.doc !== currentDocument || lastSync.open !== isOpen || lastSync.mode !== resolvedMode) {
    setLastSync({ doc: currentDocument, open: isOpen, mode: resolvedMode });
    if (isOpen) {
      setCategoryId(currentDocument?.category_id ?? '');
      setTitle(currentDocument?.title ?? '');
      setDescription(currentDocument?.description ?? '');
      setDocumentDate(currentDocument?.document_date ?? '');
      setEffectiveFrom(currentDocument?.effective_from ?? '');
      setExpiryDate(currentDocument?.expiry_date ?? '');
      setFile(null);
    }
  }

  if (!isOpen || !provider) {
    return null;
  }

  const selectedCategory = categories.find((item) => item.id === categoryId) ?? null;
  const canSubmit = isReplace || categoryId !== '';
  const titleText = isEdit ? 'Editar datos del documento' : isReplace ? 'Reemplazar documento' : 'Cargar documento';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(11,34,53,0.28)] p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-3xl border border-[rgba(15,23,42,0.1)] bg-white/95 shadow-2xl shadow-[rgba(15,23,42,0.16)]">
        <div className="border-b border-[rgba(15,23,42,0.08)] px-6 py-5">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--color-brand-500)]">
            Acuerdos
          </p>
          <h2 className="mt-2 text-xl font-bold text-[var(--color-brand-700)]">
            {titleText}
          </h2>
          <p className="mt-1 text-sm text-[var(--unilabor-neutral)]">
            {provider.name}
            {currentDocument ? ` | ${currentDocument.category_name ?? ''}` : selectedCategory ? ` | ${selectedCategory.name}` : ''}
          </p>
        </div>

        <div className="space-y-5 px-6 py-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                Categoría
              </label>
              {isReplace ? (
                <div className="flex min-h-[44px] items-center rounded-2xl border border-[rgba(15,23,42,0.1)] bg-[rgba(241,245,249,0.72)] px-4 py-2.5 text-sm text-[var(--unilabor-ink)]">
                  {currentDocument?.category_name ?? 'Sin categoría'}
                </div>
              ) : (
                <select
                  value={categoryId}
                  onChange={(event) => setCategoryId(event.target.value ? Number(event.target.value) : '')}
                  className="w-full rounded-2xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-4 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
                >
                  <option value="">Selecciona una categoría</option>
                  {categories.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                Título
              </label>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="w-full rounded-2xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-4 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
                placeholder="Título del documento"
              />
            </div>
          </div>

          {isEdit ? (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <FileCheck2 size={18} className="shrink-0" />
              <div>
                <p className="font-semibold">El PDF actual se conserva</p>
                <p className="text-xs text-emerald-700">
                  Solo se corrigen los datos (título, categoría, descripción y fechas). No se crea una versión nueva ni se altera el histórico. Para
                  cambiar el archivo usa “Reemplazar”.
                </p>
              </div>
            </div>
          ) : null}
          <div className={isEdit ? 'hidden' : ''}>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
              Archivo PDF
            </label>
            <label className="flex min-h-[52px] cursor-pointer items-center justify-between rounded-2xl border border-dashed border-[rgba(15,23,42,0.14)] bg-[rgba(241,245,249,0.72)] px-4 py-3 text-sm text-[var(--unilabor-ink)] transition hover:border-[var(--color-brand-300)]">
              <span className="truncate pr-3">{file ? file.name : 'Selecciona el PDF del documento (máx. 50 MB)'}</span>
              <UploadCloud size={18} className="text-[var(--color-brand-500)]" />
              <input
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </label>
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
              placeholder="Notas internas del documento"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                Fecha del documento
              </label>
              <DateField
                value={documentDate}
                onChange={(value) => setDocumentDate(value)}
                inputClassName="w-full rounded-2xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-4 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                Vigencia desde
              </label>
              <DateField
                value={effectiveFrom}
                onChange={(value) => setEffectiveFrom(value)}
                inputClassName="w-full rounded-2xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-4 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
                Vence
              </label>
              <DateField
                value={expiryDate}
                onChange={(value) => setExpiryDate(value)}
                inputClassName="w-full rounded-2xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-4 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-[rgba(15,23,42,0.08)] bg-[rgba(241,245,249,0.88)] px-4 py-3 text-xs text-[var(--unilabor-neutral)]">
            {isEdit
              ? 'El cambio queda registrado en la auditoría con los valores anterior y nuevo.'
              : isReplace
                ? 'La nueva carga sustituye la versión vigente: el documento actual quedará derogado y visible en el histórico.'
                : 'Este documento quedará como vigente para esta categoría.'}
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
            disabled={saving || !canSubmit || !title.trim() || (!isReplace && !isEdit && !file)}
            onClick={() =>
              void onSubmit({
                category_id: isReplace ? (currentDocument?.category_id as number) : (categoryId as number),
                title,
                description,
                document_date: documentDate,
                effective_from: effectiveFrom,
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
                {isEdit ? <PencilLine size={16} /> : <UploadCloud size={16} />}
                {isEdit ? 'Guardar cambios' : isReplace ? 'Reemplazar documento' : 'Cargar documento'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
