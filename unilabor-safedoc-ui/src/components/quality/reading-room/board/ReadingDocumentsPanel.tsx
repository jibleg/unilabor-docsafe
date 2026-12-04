import { useMemo, useState } from 'react';
import { BookOpen, CalendarClock, ChevronRight, Search, X } from 'lucide-react';
import type { BoardDocument, ReadingPublicationStatus } from '../../../../types/models';
import { matchesSearch } from '../../../../utils/search';
import { Pagination } from '../../../Pagination';
import { formatStamp } from '../../../../pages/QualityReadingRoomPage.helpers';
import { ReadingStatusChips, type ChipTone, type StatusChipOption } from '../ReadingStatusChips';
import { SelectToggle } from '../SelectToggle';
import { qCard, qChip, qInput, qualityGradient, rise } from '../../ui/qualityStyles';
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
const ROW_STAGGER = 12;
const selectClass = `${qInput} w-auto py-2 pr-8 font-medium text-slate-700`;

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
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              resetPage();
            }}
            placeholder="Buscar documento"
            aria-label="Buscar documento"
            className={`${qInput} py-2 pl-10 pr-9`}
          />
          <button
            type="button"
            onClick={() => setSearch('')}
            title="Limpiar búsqueda"
            aria-label="Limpiar búsqueda"
            className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 transition hover:bg-teal-50 hover:text-teal-700 ${search ? '' : 'invisible'}`}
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
          className={selectClass}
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
          className={selectClass}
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
        <div className="myv-rise flex flex-nowrap items-center gap-2 overflow-x-auto rounded-2xl bg-rose-50/70 px-3.5 py-2.5 ring-1 ring-rose-600/10 backdrop-blur">
          <label className="flex shrink-0 items-center gap-2 text-xs font-semibold text-slate-700">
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
          <span className="ml-auto flex shrink-0 items-center gap-1 text-xs font-semibold text-slate-500">
            <CalendarClock size={13} /> Ampliar plazo:
          </span>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => onExtendExpired(selectedIds, readingsOf(selectedIds))}
            title="Ampliar las vencidas de los documentos seleccionados"
            className={`${actionClass} border-transparent text-white shadow-[0_6px_16px_-8px_rgba(13,148,136,0.7)] enabled:hover:-translate-y-0.5 enabled:hover:brightness-110`}
            style={{ background: qualityGradient() }}
          >
            Seleccionados ({selectedIds.length} · {readingsOf(selectedIds)} venc.)
          </button>
          <button
            type="button"
            disabled={visibleEligibleIds.length === 0}
            onClick={() => onExtendExpired(visibleEligibleIds, readingsOf(visibleEligibleIds))}
            title="Ampliar las vencidas de todos los documentos que muestra el filtro"
            className={`${actionClass} border-rose-200 bg-white/80 text-rose-700 enabled:hover:border-rose-300 enabled:hover:bg-rose-50`}
          >
            Todos los vencidos ({readingsOf(visibleEligibleIds)})
          </button>
        </div>
      ) : null}

      {visible.length === 0 ? (
        <div className={`${qCard} myv-rise flex flex-col items-center px-5 py-10 text-center`}>
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-600 ring-1 ring-teal-600/10">
            <BookOpen size={26} />
          </span>
          <p className="mt-3 text-sm text-slate-500">
            {documents.length === 0 ? 'Todavía no hay documentos publicados a lectura.' : 'Ningún documento coincide con los filtros.'}
          </p>
        </div>
      ) : (
        <ul className="grid gap-2.5">
          {pageRows.map((doc, index) => {
            const extendable = canExtendExpired(doc);
            const selected = selectedSet.has(doc.publication_id);
            return (
              <li key={doc.publication_id} className="myv-rise flex items-center gap-3" style={rise(Math.min(index, ROW_STAGGER), 40, 35)}>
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
                  className={`group grid min-w-0 flex-1 grid-cols-1 items-center gap-x-4 gap-y-2 rounded-2xl border bg-white/70 px-4 py-3 text-left ring-1 backdrop-blur-xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_28px_-20px_rgba(15,23,42,0.2)] transition duration-200 hover:-translate-y-0.5 hover:border-teal-300/70 hover:bg-white hover:shadow-[0_14px_30px_-18px_rgba(13,148,136,0.4)] md:grid-cols-[minmax(0,2fr)_minmax(160px,1.3fr)_auto_auto] ${
                    selected ? 'border-teal-300 ring-teal-500/40' : 'border-white/80 ring-slate-900/[0.04]'
                  }`}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-semibold tracking-tight text-slate-800 transition-colors group-hover:text-teal-800">{doc.title}</span>
                      <span className={`${qChip} shrink-0 ring-1 ${doc.status === 'open' ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/15' : 'bg-slate-100 text-slate-600 ring-slate-500/15'}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${doc.status === 'open' ? 'bg-emerald-500' : 'bg-slate-400'}`} aria-hidden />
                        {doc.status === 'open' ? 'Abierta' : 'Cerrada'}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                      {doc.pages_total} pág. · mín. {doc.min_seconds_per_page} s/pág · publicada {formatStamp(doc.published_at)}
                      {doc.published_by_name ? ` por ${doc.published_by_name}` : ''}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {doc.counts.total > 0 ? <StatusStackBar counts={doc.counts} height={8} label={doc.title} /> : <span className="text-xs text-slate-400">Sin lectores</span>}
                    <span className="w-20 shrink-0 text-right text-[11px] font-semibold tabular-nums text-teal-700">
                      {doc.counts.signed}/{doc.counts.total} · {signedRate(doc.counts)}%
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1.5 md:justify-end">
                    {doc.counts.expired > 0 ? (
                      <span className={`${qChip} bg-rose-50 font-semibold tabular-nums text-rose-700 ring-1 ring-rose-600/15`}>{doc.counts.expired} venc.</span>
                    ) : null}
                    {doc.counts.due_soon > 0 ? (
                      <span className={`${qChip} bg-amber-50 font-semibold tabular-nums text-amber-700 ring-1 ring-amber-600/15`}>{doc.counts.due_soon} por vencer</span>
                    ) : null}
                  </span>
                  <ChevronRight size={15} className="hidden text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-teal-600 md:block" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {visible.length > PAGE_SIZE_OPTIONS[0]! ? (
        <Pagination
          tone="quality"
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
