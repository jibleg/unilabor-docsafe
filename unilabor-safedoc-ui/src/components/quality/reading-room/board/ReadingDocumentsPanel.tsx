import { useMemo, useState } from 'react';
import { BookOpen, CalendarClock, ChevronRight, Search, X } from 'lucide-react';
import type { BoardDocument, ReadingPublicationStatus } from '../../../../types/models';
import { matchesSearch } from '../../../../utils/search';
import { Pagination } from '../../../Pagination';
import { formatStamp } from '../../../../pages/QualityReadingRoomPage.helpers';
import { ReadingStatusChips, type ChipTone, type StatusChipOption } from '../ReadingStatusChips';
import { SelectToggle } from '../SelectToggle';
import { StatusLegend, StatusStackBar } from './StatusStackBar';
import { openCount, signedRate } from './readingBoard.helpers';

interface ReadingDocumentsPanelProps {
  documents: BoardDocument[];
  onOpen: (publicationId: number) => void;
  /** Abre «Ampliar plazo» para las vencidas de los documentos indicados. */
  onExtendExpired: (publicationIds: number[], readingCount: number) => void;
  /** Cambia tras una ampliación exitosa: limpia la selección. */
  selectionResetKey: number;
}

type SortKey = 'attention' | 'recent' | 'progress';
type ReadingFilter = 'all' | 'expired' | 'read' | 'in_progress' | 'pending' | 'complete';

const PUBLICATION_FILTERS: Array<{ value: ReadingPublicationStatus | 'all'; label: string }> = [
  { value: 'open', label: 'Abiertas' },
  { value: 'closed', label: 'Cerradas' },
  { value: 'all', label: 'Abiertas y cerradas' },
];

// Un documento entra en un estado si al menos una de sus lecturas está en él.
const READING_FILTERS: Array<{ value: ReadingFilter; label: string; tone: ChipTone; test: (doc: BoardDocument) => boolean }> = [
  { value: 'all', label: 'Todos', tone: 'brand', test: () => true },
  { value: 'expired', label: 'Vencidos', tone: 'rose', test: (doc) => doc.counts.expired > 0 },
  { value: 'read', label: 'Falta firmar', tone: 'sky', test: (doc) => doc.counts.read > 0 },
  { value: 'in_progress', label: 'En lectura', tone: 'amber', test: (doc) => doc.counts.in_progress > 0 },
  { value: 'pending', label: 'Sin iniciar', tone: 'slate', test: (doc) => doc.counts.pending > 0 },
  { value: 'complete', label: 'Completos', tone: 'emerald', test: (doc) => doc.counts.total > 0 && doc.counts.signed === doc.counts.total },
];

const SORTS: Array<{ value: SortKey; label: string }> = [
  { value: 'attention', label: 'Más pendientes primero' },
  { value: 'progress', label: 'Menor avance primero' },
  { value: 'recent', label: 'Más recientes primero' },
];

const PAGE_SIZE_OPTIONS = [30, 50, 70];

const compare: Record<SortKey, (left: BoardDocument, right: BoardDocument) => number> = {
  attention: (left, right) =>
    right.counts.expired - left.counts.expired || openCount(right.counts) - openCount(left.counts) || left.title.localeCompare(right.title, 'es'),
  progress: (left, right) => signedRate(left.counts) - signedRate(right.counts) || right.counts.total - left.counts.total,
  recent: (left, right) => (right.published_at ?? '').localeCompare(left.published_at ?? ''),
};

/** Se pueden ampliar sus vencidas desde aquí: publicación abierta y vencidas que no son de Inducción. */
const canExtendExpired = (doc: BoardDocument): boolean => doc.status === 'open' && doc.counts.extendable_expired > 0;

const extendBlockReason = (doc: BoardDocument): string =>
  doc.status !== 'open' ? 'Publicación cerrada: no se amplía' : 'Sus vencidas son de Inducción: las amplía RH';

const actionClass =
  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold tabular-nums transition disabled:cursor-not-allowed disabled:opacity-40';

/** Documentos publicados a lectura con su avance; el clic abre el panel de la publicación. */
export const ReadingDocumentsPanel = ({ documents, onOpen, onExtendExpired, selectionResetKey }: ReadingDocumentsPanelProps) => {
  const [publicationStatus, setPublicationStatus] = useState<ReadingPublicationStatus | 'all'>('open');
  const [readingFilter, setReadingFilter] = useState<ReadingFilter>('all');
  const [sort, setSort] = useState<SortKey>('attention');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0]!);
  const resetPage = () => setPage(1);

  // Base de los conteos de los chips: estado de la publicación + búsqueda.
  const scoped = useMemo(
    () => documents.filter((doc) => (publicationStatus === 'all' || doc.status === publicationStatus) && matchesSearch(search, doc.title)),
    [documents, publicationStatus, search],
  );
  const chipOptions: Array<StatusChipOption<ReadingFilter>> = READING_FILTERS.map((option) => ({
    value: option.value,
    label: option.label,
    tone: option.tone,
    count: scoped.filter(option.test).length,
  }));
  const activeTest = READING_FILTERS.find((option) => option.value === readingFilter)!.test;
  const visible = useMemo(() => scoped.filter(activeTest).sort(compare[sort]), [scoped, activeTest, sort]);

  // Selección de documentos para ampliar sus vencidas (solo en «Vencidos»).
  const selecting = readingFilter === 'expired';
  const [selection, setSelection] = useState<{ round: number; ids: number[] }>({ round: -1, ids: [] });
  const eligible = useMemo(() => new Map(documents.filter(canExtendExpired).map((doc) => [doc.publication_id, doc])), [documents]);
  const selectedIds = selection.round === selectionResetKey ? selection.ids.filter((id) => eligible.has(id)) : [];
  const selectedSet = new Set(selectedIds);
  const visibleEligibleIds = visible.filter(canExtendExpired).map((doc) => doc.publication_id);
  const visibleSelected = visibleEligibleIds.filter((id) => selectedSet.has(id)).length;
  const allChecked = visibleEligibleIds.length > 0 && visibleSelected === visibleEligibleIds.length;
  const readingsOf = (ids: number[]) => ids.reduce((sum, id) => sum + (eligible.get(id)?.counts.extendable_expired ?? 0), 0);

  const toggleDocument = (publicationId: number) => {
    const next = selectedSet.has(publicationId) ? selectedIds.filter((id) => id !== publicationId) : [...selectedIds, publicationId];
    setSelection({ round: selectionResetKey, ids: next });
  };
  const toggleAllVisible = () => {
    const shown = new Set(visibleEligibleIds);
    const next = allChecked ? selectedIds.filter((id) => !shown.has(id)) : [...new Set([...selectedIds, ...visibleEligibleIds])];
    setSelection({ round: selectionResetKey, ids: next });
  };

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] max-w-md flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--unilabor-neutral)]" />
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              resetPage();
            }}
            placeholder="Buscar documento"
            aria-label="Buscar documento"
            className="w-full rounded-xl border border-[rgba(0,65,106,0.14)] bg-white py-2 pl-9 pr-9 text-sm text-[var(--unilabor-ink)] outline-none focus:border-[var(--color-brand-300)]"
          />
          <button
            type="button"
            onClick={() => setSearch('')}
            title="Limpiar búsqueda"
            aria-label="Limpiar búsqueda"
            className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--unilabor-neutral)] hover:bg-[rgba(0,65,106,0.05)] ${search ? '' : 'invisible'}`}
          >
            <X size={14} />
          </button>
        </label>
        <select
          value={publicationStatus}
          onChange={(event) => {
            setPublicationStatus(event.target.value as ReadingPublicationStatus | 'all');
            resetPage();
          }}
          aria-label="Estado de la publicación"
          className="rounded-xl border border-[rgba(0,65,106,0.15)] bg-white px-3 py-2 text-sm text-[var(--color-brand-700)]"
        >
          {PUBLICATION_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value as SortKey)}
          aria-label="Ordenar documentos"
          className="rounded-xl border border-[rgba(0,65,106,0.15)] bg-white px-3 py-2 text-sm text-[var(--color-brand-700)]"
        >
          {SORTS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className="ml-auto">
          <StatusLegend />
        </span>
      </div>

      <ReadingStatusChips
        options={chipOptions}
        value={readingFilter}
        onChange={(value) => {
          setReadingFilter(value);
          resetPage();
        }}
        ariaLabel="Documentos por estado de sus lecturas"
      />

      {selecting ? (
        <div className="flex flex-nowrap items-center gap-2 overflow-x-auto rounded-xl bg-rose-50/70 px-3 py-2">
          <label className="flex shrink-0 items-center gap-2 text-xs font-semibold text-[var(--color-brand-700)]">
            <SelectToggle
              checked={allChecked}
              indeterminate={visibleSelected > 0 && !allChecked}
              disabled={visibleEligibleIds.length === 0}
              onChange={toggleAllVisible}
              ariaLabel="Seleccionar todos los documentos con vencidas ampliables"
              title={visibleEligibleIds.length > 0 ? 'Seleccionar todos los que muestra el filtro' : 'No hay vencidas que Calidad pueda ampliar'}
            />
            <span className="tabular-nums">Todos ({visibleEligibleIds.length})</span>
          </label>
          <span className="ml-auto flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--unilabor-neutral)]">
            <CalendarClock size={13} /> Ampliar plazo:
          </span>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => onExtendExpired(selectedIds, readingsOf(selectedIds))}
            title="Ampliar las vencidas de los documentos seleccionados"
            className={`${actionClass} border-[var(--color-brand-700)] bg-[var(--color-brand-700)] text-white hover:opacity-90`}
          >
            Seleccionados ({selectedIds.length} · {readingsOf(selectedIds)} venc.)
          </button>
          <button
            type="button"
            disabled={visibleEligibleIds.length === 0}
            onClick={() => onExtendExpired(visibleEligibleIds, readingsOf(visibleEligibleIds))}
            title="Ampliar las vencidas de todos los documentos que muestra el filtro"
            className={`${actionClass} border-rose-200 bg-white text-rose-700 hover:bg-rose-50`}
          >
            Todos los vencidos ({readingsOf(visibleEligibleIds)})
          </button>
        </div>
      ) : null}

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-[rgba(0,65,106,0.08)] bg-white/92 px-5 py-8 text-center">
          <BookOpen className="mx-auto text-[var(--color-brand-500)]" size={28} />
          <p className="mt-2 text-sm text-[var(--unilabor-neutral)]">
            {documents.length === 0 ? 'Todavía no hay documentos publicados a lectura.' : 'Ningún documento coincide con los filtros.'}
          </p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {pageRows.map((doc) => {
            const extendable = canExtendExpired(doc);
            const selected = selectedSet.has(doc.publication_id);
            return (
              <li key={doc.publication_id} className="flex items-center gap-3">
                {selecting ? (
                  <SelectToggle
                    checked={selected}
                    disabled={!extendable}
                    onChange={() => toggleDocument(doc.publication_id)}
                    ariaLabel={`Seleccionar ${doc.title} para ampliar sus vencidas`}
                    title={extendable ? `${doc.counts.extendable_expired} vencida(s) ampliable(s)` : extendBlockReason(doc)}
                  />
                ) : null}
                <button
                  type="button"
                  onClick={() => onOpen(doc.publication_id)}
                  title="Ver y gestionar a los lectores de este documento"
                  className={`grid min-w-0 flex-1 grid-cols-1 items-center gap-x-4 gap-y-2 rounded-2xl border bg-white/92 px-4 py-3 text-left shadow-sm transition hover:border-[var(--color-brand-300)] hover:shadow-md md:grid-cols-[minmax(0,2fr)_minmax(160px,1.3fr)_auto_auto] ${
                    selected ? 'border-[var(--color-brand-300)] ring-1 ring-[var(--color-brand-300)]' : 'border-[rgba(0,65,106,0.08)]'
                  }`}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-semibold text-[var(--color-brand-700)]">{doc.title}</span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${doc.status === 'open' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                        {doc.status === 'open' ? 'Abierta' : 'Cerrada'}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-[var(--unilabor-neutral)]">
                      {doc.pages_total} pág. · mín. {doc.min_seconds_per_page} s/pág · publicada {formatStamp(doc.published_at)}
                      {doc.published_by_name ? ` por ${doc.published_by_name}` : ''}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {doc.counts.total > 0 ? <StatusStackBar counts={doc.counts} height={8} label={doc.title} /> : <span className="text-xs text-[var(--unilabor-neutral)]">Sin lectores</span>}
                    <span className="w-20 shrink-0 text-right text-[11px] font-semibold tabular-nums text-[var(--color-brand-700)]">
                      {doc.counts.signed}/{doc.counts.total} · {signedRate(doc.counts)}%
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1.5 md:justify-end">
                    {doc.counts.expired > 0 ? (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-rose-800">{doc.counts.expired} venc.</span>
                    ) : null}
                    {doc.counts.due_soon > 0 ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-800">{doc.counts.due_soon} por vencer</span>
                    ) : null}
                  </span>
                  <ChevronRight size={15} className="hidden text-[var(--unilabor-neutral)] md:block" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {visible.length > PAGE_SIZE_OPTIONS[0]! ? (
        <Pagination
          page={currentPage}
          totalPages={totalPages}
          total={visible.length}
          pageSize={pageSize}
          onPageChange={setPage}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageSizeChange={(size) => {
            setPageSize(size);
            resetPage();
          }}
        />
      ) : null}
    </div>
  );
};
