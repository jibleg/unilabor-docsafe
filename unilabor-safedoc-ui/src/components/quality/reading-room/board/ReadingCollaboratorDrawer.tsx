import { useMemo, useState } from 'react';
import { BookPlus, Loader2, Search, UserRound } from 'lucide-react';
import { canExtendReader, type ExtendTarget } from '../../../../pages/QualityReadingRoomPage.helpers';
import type {
  AcknowledgementStatus,
  BoardCollaborator,
  BulkExtendScope,
  BoardDocument,
  CollaboratorReading,
  ReadingAssignment,
} from '../../../../types/models';
import { matchesSearch } from '../../../../utils/search';
import { Pagination } from '../../../Pagination';
import { SearchableSelect, type SearchableOption } from '../../../SearchableSelect';
import { QualityDrawer } from '../../ui/QualityDrawer';
import { QualityPrimaryButton } from '../../ui/QualityPageHeader';
import { qInput, qLabel } from '../../ui/qualityStyles';
import { ReadingBulkExtendBar } from '../ReadingBulkExtendBar';
import { ReadingReaderRow } from '../ReadingReaderRow';
import { ReadingStatusChips, type ChipTone, type StatusChipOption } from '../ReadingStatusChips';
import { StatusLegend, StatusStackBar } from './StatusStackBar';
import { NO_AREA, SITUATION_META, emptyCounts, signedRate, situationOf } from './readingBoard.helpers';

interface ReadingCollaboratorDrawerProps {
  open: boolean;
  person: BoardCollaborator | null;
  /** null mientras carga. */
  readings: CollaboratorReading[] | null;
  /** Publicaciones abiertas, para asignarle una lectura nueva. */
  openDocuments: BoardDocument[];
  assigning: boolean;
  onClose: () => void;
  onAssign: (publicationId: number) => void;
  /** Abre «Ampliar plazo» para una lectura o para un lote de este colaborador. */
  onExtend: (target: ExtendTarget) => void;
  /** Cambia tras una ampliación exitosa: limpia la selección. */
  selectionResetKey: number;
  onCancel: (reader: ReadingAssignment) => void;
  onOpenSignedCopy: (reader: ReadingAssignment) => void;
}

type StatusFilter = AcknowledgementStatus | 'todo' | 'all';

// Mismos colores que la barra de estados; «Sin firmar» agrupa todo lo pendiente.
const STATUS_FILTERS: Array<{ value: StatusFilter; label: string; tone: ChipTone }> = [
  { value: 'todo', label: 'Sin firmar', tone: 'brand' },
  { value: 'expired', label: 'Vencidas', tone: 'rose' },
  { value: 'read', label: 'Falta firmar', tone: 'sky' },
  { value: 'in_progress', label: 'En lectura', tone: 'amber' },
  { value: 'pending', label: 'Sin iniciar', tone: 'slate' },
  { value: 'signed', label: 'Firmadas', tone: 'emerald' },
  { value: 'all', label: 'Todas', tone: 'brand' },
];

const matchesStatus = (reading: CollaboratorReading, status: StatusFilter): boolean =>
  status === 'all' || (status === 'todo' ? reading.status !== 'signed' : reading.status === status);

/** Se puede ampliar desde aquí: sin firmar, de Calidad, vigente y en publicación abierta. */
const isExtendable = (reading: CollaboratorReading): boolean =>
  reading.publication_status === 'open' && canExtendReader(reading);

const PAGE_SIZE_OPTIONS = [30, 50, 70];
const ACTIVE: AcknowledgementStatus[] = ['pending', 'in_progress', 'read'];

const countReadings = (readings: CollaboratorReading[]) => {
  const counts = emptyCounts();
  for (const reading of readings) {
    counts.total += 1;
    if (reading.status === 'signed' || reading.status === 'read' || reading.status === 'in_progress' || reading.status === 'pending' || reading.status === 'expired') {
      counts[reading.status] += 1;
    }
  }
  return counts;
};

/** Detalle de un colaborador: todas sus lecturas vigentes y lo que se puede hacer con cada una. */
export const ReadingCollaboratorDrawer = ({
  open,
  person,
  readings,
  openDocuments,
  assigning,
  onClose,
  onAssign,
  onExtend,
  onCancel,
  onOpenSignedCopy,
  selectionResetKey,
}: ReadingCollaboratorDrawerProps) => {
  const [status, setStatus] = useState<StatusFilter>('todo');
  const [search, setSearch] = useState('');
  const [assignTarget, setAssignTarget] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0]!);

  const all = useMemo(() => readings ?? [], [readings]);
  const counts = useMemo(() => countReadings(all), [all]);
  const unsigned = counts.total - counts.signed;

  const searched = useMemo(() => all.filter((reading) => matchesSearch(search, reading.publication_title)), [all, search]);
  const filtered = useMemo(() => searched.filter((reading) => matchesStatus(reading, status)), [searched, status]);
  const statusOptions: Array<StatusChipOption<StatusFilter>> = STATUS_FILTERS.map((option) => ({
    ...option,
    count: searched.filter((reading) => matchesStatus(reading, option.value)).length,
  }));

  // Selección para ampliar en lote; vale para la «ronda» actual y se vacía tras ampliar.
  const [selection, setSelection] = useState<{ round: number; ids: number[] }>({ round: -1, ids: [] });
  const eligibleIds = useMemo(() => new Set(all.filter(isExtendable).map((reading) => reading.id)), [all]);
  const selectedIds = selection.round === selectionResetKey ? selection.ids.filter((id) => eligibleIds.has(id)) : [];
  const selectedSet = new Set(selectedIds);
  const filteredEligibleIds = filtered.filter((reading) => eligibleIds.has(reading.id)).map((reading) => reading.id);
  const filteredSelectedCount = filteredEligibleIds.filter((id) => selectedSet.has(id)).length;
  const expiredCount = all.filter((reading) => reading.status === 'expired' && eligibleIds.has(reading.id)).length;

  const toggleReading = (reading: ReadingAssignment) => {
    const next = selectedSet.has(reading.id) ? selectedIds.filter((id) => id !== reading.id) : [...selectedIds, reading.id];
    setSelection({ round: selectionResetKey, ids: next });
  };

  const toggleAllFiltered = () => {
    const allSelected = filteredEligibleIds.length > 0 && filteredSelectedCount === filteredEligibleIds.length;
    const shown = new Set(filteredEligibleIds);
    const next = allSelected ? selectedIds.filter((id) => !shown.has(id)) : [...new Set([...selectedIds, ...filteredEligibleIds])];
    setSelection({ round: selectionResetKey, ids: next });
  };

  const requestBulkExtend = (scope: BulkExtendScope) => {
    if (!person) return;
    const count = scope === 'selected' ? selectedIds.length : scope === 'expired' ? expiredCount : eligibleIds.size;
    onExtend({
      kind: 'collaborator',
      userId: person.user_id,
      userName: person.full_name,
      scope,
      count,
      ...(scope === 'selected' ? { readingIds: selectedIds } : {}),
    });
  };

  // Se le puede asignar cualquier publicación abierta donde no tenga lectura
  // activa ni firmada (si solo tiene una vencida, se le reasigna desde cero).
  const assignOptions = useMemo<SearchableOption[]>(() => {
    const blocked = new Set(all.filter((reading) => reading.status === 'signed' || ACTIVE.includes(reading.status)).map((reading) => reading.publication_id));
    const expired = new Set(all.filter((reading) => reading.status === 'expired').map((reading) => reading.publication_id));
    return openDocuments
      .filter((doc) => !blocked.has(doc.publication_id))
      .sort((left, right) => left.title.localeCompare(right.title, 'es'))
      .map((doc) => ({
        value: String(doc.publication_id),
        label: doc.title,
        hint: expired.has(doc.publication_id) ? 'Tiene una vencida: se reasigna desde cero' : `${doc.pages_total} pág.`,
      }));
  }, [all, openDocuments]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const situation = SITUATION_META[situationOf({ ...counts, due_soon: person?.counts.due_soon ?? 0 })];

  return (
    <QualityDrawer
      open={open}
      onClose={onClose}
      icon={UserRound}
      eyebrow="Sala de lectura"
      widthClass="max-w-3xl"
      title={person?.full_name ?? 'Colaborador'}
      subtitle={person ? [person.position, person.area ?? NO_AREA, person.email].filter(Boolean).join(' · ') : 'Cargando…'}
    >
      {!person || readings === null ? (
        <div className="space-y-3 py-2" aria-busy="true">
          <div className="h-24 animate-pulse rounded-2xl bg-slate-200/70" />
          <div className="h-16 animate-pulse rounded-2xl bg-slate-200/60" />
          <div className="h-12 animate-pulse rounded-xl bg-slate-200/50" />
          <div className="flex justify-center pt-2">
            <Loader2 size={20} className="animate-spin text-teal-600" />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="myv-rise rounded-2xl bg-gradient-to-br from-teal-50/80 to-white p-4 ring-1 ring-teal-600/10">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${situation.tone}`}>{situation.label}</span>
              <span className="text-sm font-semibold tabular-nums tracking-tight text-teal-800">{signedRate(counts)}% firmado</span>
              <span className="text-xs tabular-nums text-slate-500">
                {counts.signed} de {counts.total} · {unsigned} sin firmar{counts.expired > 0 ? ` · ${counts.expired} vencida(s)` : ''}
              </span>
            </div>
            {counts.total > 0 ? (
              <div className="mt-3 space-y-2">
                <StatusStackBar counts={counts} height={10} label={person.full_name} />
                <StatusLegend />
              </div>
            ) : null}
          </div>

          <div className="myv-rise flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200/70 bg-white/70 p-3.5" style={{ animationDelay: '60ms' }}>
            <div className="min-w-[240px] flex-1">
              <span className={qLabel}>Asignarle una lectura</span>
              <SearchableSelect
                value={assignTarget}
                options={assignOptions}
                onChange={setAssignTarget}
                clearable={false}
                disabled={assignOptions.length === 0}
                placeholder={assignOptions.length === 0 ? 'Ya tiene todas las publicaciones abiertas' : 'Elige un documento publicado…'}
                searchPlaceholder="Buscar documento…"
              />
            </div>
            <QualityPrimaryButton
              disabled={assigning || !assignTarget}
              onClick={() => {
                onAssign(Number(assignTarget));
                setAssignTarget('');
              }}
              className="h-[42px]"
            >
              {assigning ? <Loader2 size={14} className="animate-spin" /> : <BookPlus size={14} />} Asignar
            </QualityPrimaryButton>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[200px] flex-1">
              <Search size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Buscar documento"
                aria-label="Buscar documento"
                className={`${qInput} py-2 pl-9`}
              />
            </label>
            <span className="text-xs tabular-nums text-slate-500">
              {filtered.length} de {counts.total}
            </span>
          </div>

          <ReadingStatusChips
            options={statusOptions}
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
          />

          <ReadingBulkExtendBar
            filteredEligibleCount={filteredEligibleIds.length}
            filteredSelectedCount={filteredSelectedCount}
            selectedCount={selectedIds.length}
            expiredCount={expiredCount}
            unsignedCount={eligibleIds.size}
            onToggleAll={toggleAllFiltered}
            onExtend={requestBulkExtend}
            contextLabel="de este colaborador"
            unitLabel="lecturas"
          />

          {counts.total === 0 ? (
            <p className="rounded-2xl bg-slate-50/70 py-8 text-center text-sm text-slate-500 ring-1 ring-slate-900/[0.03]">No tiene lecturas asignadas.</p>
          ) : filtered.length === 0 ? (
            <p className="rounded-2xl bg-slate-50/70 py-8 text-center text-sm text-slate-500 ring-1 ring-slate-900/[0.03]">Ninguna lectura coincide con el filtro.</p>
          ) : (
            <ul className="space-y-2">
              {pageRows.map((reading) => (
                <ReadingReaderRow
                  key={reading.id}
                  reader={reading}
                  heading={{
                    title: reading.publication_title,
                    subtitle: reading.publication_status === 'open' ? 'Publicación abierta' : 'Publicación cerrada',
                  }}
                  publicationOpen={reading.publication_status === 'open'}
                  selected={selectedSet.has(reading.id)}
                  onToggleSelected={toggleReading}
                  onExtend={(target) => onExtend({ kind: 'one', reader: target })}
                  onCancel={onCancel}
                  onOpenSignedCopy={onOpenSignedCopy}
                />
              ))}
            </ul>
          )}

          {filtered.length > PAGE_SIZE_OPTIONS[0]! ? (
            <Pagination
              tone="quality"
              compact
              page={currentPage}
              totalPages={totalPages}
              total={filtered.length}
              pageSize={pageSize}
              onPageChange={setPage}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          ) : null}
        </div>
      )}
    </QualityDrawer>
  );
};
