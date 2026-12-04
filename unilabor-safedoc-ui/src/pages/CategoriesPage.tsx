import { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit3, FolderTree, Plus, RefreshCw, Search, Tags, Trash2 } from 'lucide-react';
import { createCategory, deleteCategoryById, fetchCategories, getApiErrorMessage, updateCategory } from '../api/service';
import { Pagination } from '../components/Pagination';
import { CategoryFormModal } from '../components/quality/categories/CategoryFormModal';
import { QualityPageHeader, QualityPrimaryButton } from '../components/quality/ui/QualityPageHeader';
import { QualityStatTile } from '../components/quality/ui/QualityStatTile';
import { qCard, qDangerIconButton, qGhostButton, qIconButton, qInput, qualityGradient, rise } from '../components/quality/ui/qualityStyles';
import type { Category } from '../types/models';
import { confirmAction } from '../utils/confirm';
import { notifyError, notifySuccess, notifyWarning } from '../utils/notify';
import { matchesSearch } from '../utils/search';

const PAGE_SIZE = 30;

/** Iniciales de la categoría para su distintivo ("Coagulación - BFT II" → "CB"). */
const initialsOf = (name: string): string =>
  name
    .split(/[\s\-–/]+/)
    .filter((word) => word.length > 2 || /^[A-ZÁÉÍÓÚ]+$/.test(word))
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('') || name.slice(0, 2).toUpperCase();

export const CategoriesPage = () => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  // null = cerrado; { category: null } = alta; { category } = edición.
  const [form, setForm] = useState<{ category: Category | null } | null>(null);
  const [saving, setSaving] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      setCategories(await fetchCategories());
    } catch (requestError) {
      notifyError(getApiErrorMessage(requestError, 'No se pudieron cargar las categorías'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const filtered = useMemo(
    () =>
      categories
        .filter((category) => matchesSearch(query, category.name))
        .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })),
    [categories, query],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(currentPage, totalPages);
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const closeForm = useCallback(() => setForm(null), []);

  const submitForm = async (rawName: string) => {
    const name = rawName.trim();
    if (!name) {
      notifyWarning('El nombre de la categoría es obligatorio');
      return;
    }
    const editing = form?.category ?? null;
    setSaving(true);
    try {
      if (editing) {
        const updated = await updateCategory(editing.id, name);
        setCategories((current) => current.map((category) => (category.id === editing.id ? { ...category, name: updated.name } : category)));
        notifySuccess('Categoría actualizada');
      } else {
        await createCategory(name);
        notifySuccess('Categoría creada');
        await loadCategories();
      }
      setForm(null);
    } catch (requestError) {
      notifyError(getApiErrorMessage(requestError, editing ? 'No se pudo actualizar la categoría' : 'No se pudo crear la categoría'));
    } finally {
      setSaving(false);
    }
  };

  const removeCategory = async (category: Category) => {
    const confirmed = await confirmAction(
      'Eliminar categoría',
      `Se eliminará la categoría «${category.name}». Esta acción no se puede deshacer.`,
      'Eliminar',
    );
    if (!confirmed) return;
    setDeletingId(category.id);
    try {
      await deleteCategoryById(category.id);
      setCategories((current) => current.filter((item) => item.id !== category.id));
      notifySuccess('Categoría eliminada correctamente');
    } catch (requestError) {
      notifyError(getApiErrorMessage(requestError, 'No se pudo eliminar la categoría'));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <QualityPageHeader
        icon={Tags}
        title="Categorías"
        subtitle="Áreas con las que se clasifican los documentos del SGC."
        actions={
          <>
            <button type="button" onClick={() => void loadCategories()} disabled={loading} className={qGhostButton} title="Recargar">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Recargar</span>
            </button>
            <QualityPrimaryButton onClick={() => setForm({ category: null })}>
              <Plus size={17} /> Nueva categoría
            </QualityPrimaryButton>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,240px)_1fr] sm:items-stretch">
          <QualityStatTile icon={FolderTree} label="Categorías registradas" value={categories.length} index={0} />
          <div className={`${qCard} myv-rise flex items-center gap-3 px-4 py-3`} style={rise(1, 80, 70)}>
            <div className="relative flex-1">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Buscar categoría…"
                aria-label="Buscar categoría"
                className={`${qInput} pl-9`}
              />
            </div>
            {query && (
              <span className="shrink-0 text-xs text-slate-500">
                {filtered.length} resultado{filtered.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </div>
      </QualityPageHeader>

      <div className={`${qCard} myv-rise overflow-hidden`} style={{ animationDelay: '240ms' }}>
        {loading && categories.length === 0 ? (
          <ul className="divide-y divide-slate-100" aria-busy="true">
            {Array.from({ length: 6 }, (_, index) => (
              <li key={index} className="flex animate-pulse items-center gap-3 px-5 py-3.5">
                <span className="h-9 w-9 rounded-xl bg-slate-200/70" />
                <span className="h-3.5 w-1/3 rounded bg-slate-200/70" />
              </li>
            ))}
          </ul>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-600 ring-1 ring-teal-600/10">
              <Tags size={24} strokeWidth={1.6} />
            </span>
            <p className="mt-4 text-sm font-semibold text-slate-800">{query ? 'Ninguna categoría coincide con la búsqueda.' : 'Aún no hay categorías.'}</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100/80">
            {visible.map((category, index) => {
              const isDeleting = deletingId === category.id;
              return (
                <li
                  key={category.id}
                  className="myv-rise group relative flex items-center gap-3 px-5 py-3 transition-colors duration-200 hover:bg-teal-50/40"
                  style={rise(Math.min(index, 14), 280, 25)}
                >
                  <span
                    className="pointer-events-none absolute inset-y-2 left-0 w-0.5 origin-center scale-y-0 rounded-full transition-transform duration-300 group-hover:scale-y-100"
                    style={{ background: qualityGradient(180) }}
                    aria-hidden
                  />
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[11px] font-semibold tracking-wide text-white shadow-sm transition duration-300 group-hover:scale-105 group-hover:-rotate-3"
                    style={{ background: qualityGradient(), opacity: isDeleting ? 0.5 : 1 }}
                    aria-hidden
                  >
                    {initialsOf(category.name)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{category.name}</span>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition group-hover:opacity-100 group-focus-within:opacity-100">
                    <button
                      type="button"
                      onClick={() => setForm({ category })}
                      disabled={isDeleting}
                      className={qIconButton}
                      title="Editar"
                      aria-label={`Editar ${category.name}`}
                    >
                      <Edit3 size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeCategory(category)}
                      disabled={isDeleting}
                      className={qDangerIconButton}
                      title="Eliminar"
                      aria-label={`Eliminar ${category.name}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {filtered.length > PAGE_SIZE && (
        <Pagination tone="quality" page={page} totalPages={totalPages} total={filtered.length} pageSize={PAGE_SIZE} onPageChange={setCurrentPage} />
      )}

      {form && (
        <CategoryFormModal
          key={form.category?.id ?? 'new'}
          initialName={form.category?.name ?? null}
          saving={saving}
          onClose={closeForm}
          onSubmit={(name) => void submitForm(name)}
        />
      )}
    </div>
  );
};
