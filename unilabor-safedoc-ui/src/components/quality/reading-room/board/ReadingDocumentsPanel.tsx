import { useMemo, useState } from 'react';
import { BookOpen, ChevronRight, Search, X } from 'lucide-react';
import type { BoardDocument, ReadingPublicationStatus } from '../../../../types/models';
import { matchesSearch } from '../../../../utils/search';
import { Pagination } from '../../../Pagination';
import { formatStamp } from '../../../../pages/QualityReadingRoomPage.helpers';
import { StatusLegend, StatusStackBar } from './StatusStackBar';
import { openCount, signedRate } from './readingBoard.helpers';

interface ReadingDocumentsPanelProps {
  documents: BoardDocument[];
  onOpen: (publicationId: number) => void;
}

type SortKey = 'attention' | 'recent' | 'progress';

const STATUS_FILTERS: Array<{ value: ReadingPublicationStatus | 'all'; label: string }> = [
  { value: 'open', label: 'Abiertas' },
  { value: 'closed', label: 'Cerradas' },
  { value: 'all', label: 'Todas' },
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

/** Documentos publicados a lectura con su avance; el clic abre el panel de la publicación. */
export const ReadingDocumentsPanel = ({ documents, onOpen }: ReadingDocumentsPanelProps) => {
  const [status, setStatus] = useState<ReadingPublicationStatus | 'all'>('open');
  const [sort, setSort] = useState<SortKey>('attention');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0]!);

  const statusCounts = useMemo(
    () => ({
      all: documents.length,
      open: documents.filter((doc) => doc.status === 'open').length,
      closed: documents.filter((doc) => doc.status === 'closed').length,
    }),
    [documents],
  );

  const visible = useMemo(
    () =>
      documents
        .filter((doc) => (status === 'all' || doc.status === status) && matchesSearch(search, doc.title))
        .sort(compare[sort]),
    [documents, status, search, sort],
  );

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const resetPage = () => setPage(1);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => {
              setStatus(option.value);
              resetPage();
            }}
            className={`rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${
              status === option.value ? 'bg-[var(--color-brand-700)] text-white' : 'border border-[rgba(0,65,106,0.15)] bg-white text-[var(--color-brand-700)]'
            }`}
          >
            {option.label} ({statusCounts[option.value]})
          </button>
        ))}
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

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-[rgba(0,65,106,0.08)] bg-white/92 px-5 py-8 text-center">
          <BookOpen className="mx-auto text-[var(--color-brand-500)]" size={28} />
          <p className="mt-2 text-sm text-[var(--unilabor-neutral)]">
            {documents.length === 0 ? 'Todavía no hay documentos publicados a lectura.' : 'Ningún documento coincide con los filtros.'}
          </p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {pageRows.map((doc) => (
            <li key={doc.publication_id}>
              <button
                type="button"
                onClick={() => onOpen(doc.publication_id)}
                title="Ver y gestionar a los lectores de este documento"
                className="grid w-full grid-cols-1 items-center gap-x-4 gap-y-2 rounded-2xl border border-[rgba(0,65,106,0.08)] bg-white/92 px-4 py-3 text-left shadow-sm transition hover:border-[var(--color-brand-300)] hover:shadow-md md:grid-cols-[minmax(0,2fr)_minmax(160px,1.3fr)_auto_auto]"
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
          ))}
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
