import { useEffect, useId, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CalendarDays, FileText, Loader2, Save, SlidersHorizontal, Upload } from 'lucide-react';
import { SLIDING_INDICATOR_CLASS, useSlidingIndicator } from '../../hooks/useSlidingIndicator';
import { FormFieldError } from '../FormFieldError';
import { SearchableSelect } from '../SearchableSelect';
import { QualityModal } from '../quality/ui/QualityModal';
import { QualityPrimaryButton } from '../quality/ui/QualityPageHeader';
import { qGhostButton, qInput, qLabel, QUALITY, qualityGradient } from '../quality/ui/qualityStyles';
import type { Category } from '../../types/models';

export interface DocumentEditorFormData {
  title: string;
  category_id: string;
  description: string;
  code: string;
  publish_date: string;
  expiry_date: string;
  file: File | null;
}

type EditorTab = 'properties' | 'file';

const TABS: Array<{ key: EditorTab; label: string; icon: typeof FileText }> = [
  { key: 'properties', label: 'Propiedades', icon: SlidersHorizontal },
  { key: 'file', label: 'Archivo PDF', icon: FileText },
];

interface DocumentEditorModalProps {
  isOpen: boolean;
  /** Ícono del encabezado hero (por defecto, un documento). */
  icon?: LucideIcon;
  title: string;
  subtitle: string;
  error: string | null;
  categories: Category[];
  loadingCategories: boolean;
  submitting: boolean;
  submitLabel: string;
  submittingLabel: string;
  formData: DocumentEditorFormData;
  setFormData: React.Dispatch<React.SetStateAction<DocumentEditorFormData>>;
  titleError?: string;
  categoryError?: string;
  fileError?: string;
  getFieldProps: (fieldName: string) => Record<string, unknown>;
  onChangeCapture: React.FormEventHandler<HTMLFormElement>;
  onInvalidCapture: React.FormEventHandler<HTMLFormElement>;
  onClose: () => void;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  fileSectionTitle: string;
  fileSectionDescription: string;
  existingFileName?: string;
  emptyFileStateLabel?: string;
  fileInputPlaceholder: string;
  fileHint: string;
  fileRequired?: boolean;
  allowFileSelection?: boolean;
  allowRemoveSelectedFile?: boolean;
}

export const DocumentEditorModal = ({
  isOpen,
  icon = FileText,
  title,
  subtitle,
  error,
  categories,
  loadingCategories,
  submitting,
  submitLabel,
  submittingLabel,
  formData,
  setFormData,
  titleError,
  categoryError,
  fileError,
  getFieldProps,
  onChangeCapture,
  onInvalidCapture,
  onClose,
  onSubmit,
  fileSectionTitle,
  fileSectionDescription,
  existingFileName,
  emptyFileStateLabel = 'Sin archivo seleccionado',
  fileInputPlaceholder,
  fileHint,
  fileRequired = false,
  allowFileSelection = true,
  allowRemoveSelectedFile = true,
}: DocumentEditorModalProps) => {
  const [isDragActive, setIsDragActive] = useState(false);
  // Pestañas: las propiedades y el archivo van en paneles distintos para que el
  // modal no desborde en altura. Ambos paneles quedan montados (solo se ocultan)
  // para que la validación nativa del formulario siga viendo todos los campos.
  const [activeTab, setActiveTab] = useState<EditorTab>('properties');
  const { containerRef: tabsContainerRef, indicatorRef: tabsIndicatorRef, itemRef: tabsItemRef } = useSlidingIndicator(activeTab);
  const fileInputId = useId();
  const formId = useId();
  // La categoria se elige en un dropdown con buscador; un input oculto conserva
  // la validacion nativa (obligatorio) y avisa al formulario cuando cambia.
  const categoryInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (categoryInputRef.current && formData.category_id) {
      categoryInputRef.current.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, [formData.category_id]);

  if (!isOpen) {
    return null;
  }

  // Los dos paneles se apilan en la misma celda: el modal mide siempre lo que
  // mide el panel mas alto y no cambia de tamanio al pasar de una pestaña a otra.
  const panelClass = (tab: EditorTab) =>
    `col-start-1 row-start-1 grid gap-5 self-start md:grid-cols-2 ${activeTab === tab ? '' : 'invisible pointer-events-none'}`;
  const propertiesHasError = Boolean(titleError || categoryError);
  const fileHasError = Boolean(fileError);

  // Un campo inválido en la pestaña oculta no se puede enfocar: se cambia a su pestaña.
  const handleInvalid: React.FormEventHandler<HTMLFormElement> = (event) => {
    const target = event.target as HTMLInputElement | null;
    setActiveTab(target?.type === 'file' ? 'file' : 'properties');
    onInvalidCapture(event);
  };

  const applySelectedFile = (selectedFile: File | null) => {
    setFormData((currentForm) => ({
      ...currentForm,
      file: selectedFile,
    }));
  };

  const handleDragOver = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setIsDragActive(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setIsDragActive(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragActive(false);
    const selectedFile = event.dataTransfer.files?.[0] ?? null;
    applySelectedFile(selectedFile);
  };

  const inputClass = (hasError = false) =>
    hasError ? `${qInput} !border-rose-400/70 !bg-rose-50/60 focus:!border-rose-500 focus:!ring-rose-500/10` : qInput;

  return (
    <QualityModal
      icon={icon}
      title={title}
      subtitle={subtitle}
      eyebrow="Calidad · Repositorio"
      onClose={onClose}
      busy={submitting}
      widthClass="max-w-3xl"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={submitting} className={qGhostButton}>
            Cancelar
          </button>
          <QualityPrimaryButton type="submit" form={formId} disabled={submitting || loadingCategories}>
            {submitting ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            {submitting ? submittingLabel : submitLabel}
          </QualityPrimaryButton>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} onInvalidCapture={handleInvalid} onChangeCapture={onChangeCapture} className="space-y-5">
        <div
          ref={tabsContainerRef}
          className="relative inline-flex gap-1 rounded-2xl border border-white/80 bg-slate-100/70 p-1 ring-1 ring-slate-900/[0.04]"
          role="tablist"
          aria-label="Secciones del documento"
        >
          <span
            ref={tabsIndicatorRef}
            className={`${SLIDING_INDICATOR_CLASS} rounded-xl`}
            style={{ background: qualityGradient(), boxShadow: `0 10px 20px -12px ${QUALITY.glow}` }}
            aria-hidden
          />
          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            const hasError = tab.key === 'properties' ? propertiesHasError : fileHasError;
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                ref={tabsItemRef(tab.key)}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.key)}
                className={`relative z-10 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors duration-300 ${
                  active ? 'text-white' : 'text-slate-600 hover:text-teal-800'
                }`}
              >
                <Icon size={13} /> {tab.label}
                {hasError ? <span className="h-1.5 w-1.5 rounded-full bg-rose-500" aria-label="Con errores" /> : null}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="myv-rise rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="grid">
          <div className={panelClass('properties')} role="tabpanel" aria-label="Propiedades" aria-hidden={activeTab !== 'properties'}>
            <div className="md:col-span-2">
              <label className={qLabel}>
                Título del documento <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                value={formData.title}
                data-value-missing="Ingresa el título del documento."
                {...getFieldProps('title')}
                className={inputClass(Boolean(titleError))}
                onChange={(event) =>
                  setFormData((currentForm) => ({
                    ...currentForm,
                    title: event.target.value,
                  }))
                }
              />
              <FormFieldError id="title-error" message={titleError} />
            </div>

            <div>
              <label className={qLabel}>
                Área / Categoría <span className="text-rose-400">*</span>
              </label>
              <div className={categoryError ? 'rounded-xl ring-2 ring-rose-500/30' : ''}>
                <SearchableSelect
                  value={formData.category_id}
                  onChange={(value) =>
                    setFormData((currentForm) => ({
                      ...currentForm,
                      category_id: value,
                    }))
                  }
                  options={categories.map((category) => ({ value: String(category.id), label: category.name }))}
                  placeholder={loadingCategories ? 'Cargando categorías...' : 'Seleccionar área...'}
                  searchPlaceholder="Buscar área o categoría..."
                  disabled={loadingCategories}
                  clearable={false}
                />
              </div>
              <input
                ref={categoryInputRef}
                type="text"
                required
                tabIndex={-1}
                aria-hidden="true"
                value={formData.category_id}
                // readOnly dejaria al campo fuera de la validacion nativa; el valor lo fija el dropdown.
                onChange={() => undefined}
                data-value-missing="Selecciona el área o categoría del documento."
                {...getFieldProps('category_id')}
                className="sr-only"
              />
              <FormFieldError id="category_id-error" message={categoryError} />
            </div>

            <div>
              <label className={qLabel}>Código del documento (SGC)</label>
              <input
                type="text"
                value={formData.code}
                placeholder="Ej. REH-INS-001"
                className={inputClass()}
                onChange={(event) =>
                  setFormData((currentForm) => ({
                    ...currentForm,
                    code: event.target.value,
                  }))
                }
              />
            </div>

            <div>
              <label className={qLabel}>Fecha de publicación</label>
              <div className="relative">
                <CalendarDays size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="date"
                  value={formData.publish_date}
                  className={`${inputClass()} !pl-10`}
                  onChange={(event) =>
                    setFormData((currentForm) => ({
                      ...currentForm,
                      publish_date: event.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div>
              <label className={qLabel}>Fecha de vencimiento</label>
              <div className="relative">
                <CalendarDays size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="date"
                  value={formData.expiry_date}
                  className={`${inputClass()} !pl-10`}
                  onChange={(event) =>
                    setFormData((currentForm) => ({
                      ...currentForm,
                      expiry_date: event.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className={qLabel}>Descripción y metadatos de búsqueda</label>
              <textarea
                rows={3}
                value={formData.description}
                className={`${inputClass()} resize-none`}
                onChange={(event) =>
                  setFormData((currentForm) => ({
                    ...currentForm,
                    description: event.target.value,
                  }))
                }
              />
            </div>
          </div>

          <div className={panelClass('file')} role="tabpanel" aria-label="Archivo PDF" aria-hidden={activeTab !== 'file'}>
            <div className="rounded-2xl border border-white/80 bg-teal-50/50 p-4 ring-1 ring-teal-600/10 md:col-span-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">{fileSectionTitle}</p>
              <p className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-teal-600 ring-1 ring-teal-600/15">
                  <FileText size={16} />
                </span>
                {existingFileName || formData.file?.name || emptyFileStateLabel}
              </p>
            </div>

            <div className="md:col-span-2">
              <div className="mb-2 flex items-center justify-between">
                <label className={`${qLabel} !mb-0`}>
                  Archivo PDF {fileRequired ? <span className="text-rose-400">*</span> : null}
                </label>
                {allowRemoveSelectedFile && formData.file && (
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((currentForm) => ({
                        ...currentForm,
                        file: null,
                      }))
                    }
                    className="text-xs font-medium text-slate-500 transition hover:text-rose-600"
                  >
                    Quitar archivo
                  </button>
                )}
              </div>

              <div className="rounded-2xl bg-slate-50/80 px-4 py-3 text-xs leading-6 text-slate-600 ring-1 ring-slate-900/[0.04]">
                {fileSectionDescription}
              </div>

              {allowFileSelection ? (
                <label
                  htmlFor={fileInputId}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`group relative mt-3 flex cursor-pointer justify-center rounded-2xl border-2 border-dashed px-6 pb-6 pt-5 transition duration-300 ${
                    fileError
                      ? 'border-rose-300 bg-rose-50/70'
                      : isDragActive
                        ? 'border-teal-400 bg-teal-50/70 shadow-[0_16px_32px_-18px_rgba(14,165,164,0.45)]'
                        : 'border-slate-200 bg-white/60 hover:border-teal-300 hover:bg-teal-50/40'
                  }`}
                >
                  <div className="space-y-2 text-center">
                    <span
                      className={`mx-auto flex h-11 w-11 items-center justify-center rounded-2xl ring-1 transition duration-300 group-hover:-translate-y-0.5 group-hover:scale-105 ${
                        fileError ? 'bg-rose-50 text-rose-500 ring-rose-600/10' : 'bg-teal-50 text-teal-600 ring-teal-600/10'
                      }`}
                    >
                      <Upload size={19} />
                    </span>
                    <p className={`text-sm ${fileError ? 'text-rose-700' : 'text-slate-700'}`}>
                      {formData.file ? <span className="font-semibold text-slate-900">{formData.file.name}</span> : fileInputPlaceholder}
                    </p>
                    <p className="text-xs text-slate-500">{isDragActive ? 'Suelta el archivo aquí para cargarlo.' : fileHint}</p>
                  </div>
                  <input
                    id={fileInputId}
                    type="file"
                    accept=".pdf"
                    required={fileRequired}
                    data-value-missing="Adjunta el archivo PDF que deseas publicar."
                    {...getFieldProps('file')}
                    className="absolute inset-0 cursor-pointer opacity-0"
                    onChange={(event) => applySelectedFile(event.target.files ? event.target.files[0] : null)}
                  />
                </label>
              ) : (
                <div className="mt-3 rounded-2xl bg-slate-50/80 px-4 py-3 text-xs text-slate-500 ring-1 ring-slate-900/[0.04]">{fileHint}</div>
              )}
              <FormFieldError id="file-error" message={fileError} />
            </div>
          </div>
        </div>
      </form>
    </QualityModal>
  );
};
