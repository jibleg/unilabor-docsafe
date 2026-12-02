import { useMemo, useState } from 'react';
import { Loader2, Lock, Search, UserPlus } from 'lucide-react';
import type { AssignReadersPayload } from '../../../api/service.api-quality-reading';
import {
  canExtendReader,
  formatStamp,
  signedPercent,
  type ExtendTarget,
} from '../../../pages/QualityReadingRoomPage.helpers';
import type {
  AcknowledgementStatus,
  AssignableArea,
  AssignableUser,
  BulkExtendScope,
  ReadingAssignment,
  ReadingPublication,
} from '../../../types/models';
import { DrawerShell } from '../../attendance/schedule/DrawerShell';
import { Pagination } from '../../Pagination';
import { SearchableSelect, type SearchableOption } from '../../SearchableSelect';
import { matchesSearch } from '../../../utils/search';
import { ReadingBulkExtendBar } from './ReadingBulkExtendBar';
import { ReadingReaderRow } from './ReadingReaderRow';
import { ReadingStatusChips, type ChipTone, type StatusChipOption } from './ReadingStatusChips';

interface ReadingPublicationDrawerProps {
  open: boolean;
  /** null mientras carga (o si no se pudo abrir). */
  detail: { publication: ReadingPublication; readers: ReadingAssignment[] } | null;
  areas: AssignableArea[];
  users: AssignableUser[];
  assigning: boolean;
  onClose: () => void;
  onAssign: (payload: AssignReadersPayload) => void;
  onCancelReader: (reader: ReadingAssignment) => void;
  /** Abre «Ampliar plazo» para un lector o para un lote. */
  onExtend: (target: ExtendTarget) => void;
  /** Cambia tras una ampliación exitosa: limpia la selección. */
  selectionResetKey: number;
  onOpenSignedCopy: (reader: ReadingAssignment) => void;
  onClosePublication: (publication: ReadingPublication) => void;
}

type StatusFilter = AcknowledgementStatus | 'all';

const STATUS_FILTERS: Array<{ value: StatusFilter; label: string; tone: ChipTone }> = [
  { value: 'all', label: 'Todos', tone: 'brand' },
  { value: 'pending', label: 'Pendientes', tone: 'slate' },
  { value: 'in_progress', label: 'En lectura', tone: 'amber' },
  { value: 'read', label: 'Falta firmar', tone: 'sky' },
  { value: 'signed', label: 'Firmados', tone: 'emerald' },
  { value: 'expired', label: 'Vencidos', tone: 'rose' },
];

const PAGE_SIZE_OPTIONS = [30, 50, 70];

type AssignMode = 'all' | 'area' | 'user';

const TARGET_LABEL: Record<AssignMode, string> = { all: 'Área o colaborador', area: 'Área', user: 'Colaborador' };

/**
 * Panel de una publicación de la Sala de Lectura: avance de lectura y firma de
 * cada colaborador asignado, asignación de lectores y acciones por lector.
 */
export const ReadingPublicationDrawer = ({
  open,
  detail,
  areas,
  users,
  assigning,
  onClose,
  onAssign,
  onCancelReader,
  onExtend,
  selectionResetKey,
  onOpenSignedCopy,
  onClosePublication,
}: ReadingPublicationDrawerProps) => {
  const [assignMode, setAssignMode] = useState<AssignMode>('all');
  // Área o colaborador elegido, según el modo; se limpia al cambiar de modo.
  const [assignTarget, setAssignTarget] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0]!);

  const readers = useMemo(() => {
    return (detail?.readers ?? []).filter(
      (reader) =>
        (status === 'all' || reader.status === status) &&
        matchesSearch(search, `${reader.user_name} ${reader.employee_area ?? ''} ${reader.user_email}`),
    );
  }, [detail, search, status]);

  // Selección para ampliar en lote. Vale solo para la publicación y la "ronda"
  // en que se hizo: al cambiar de publicación o tras ampliar queda vacía.
  const selectionScope = `${detail?.publication.id ?? 0}:${selectionResetKey}`;
  const [selection, setSelection] = useState<{ scope: string; ids: number[] }>({ scope: '', ids: [] });
  const allReaders = useMemo(() => detail?.readers ?? [], [detail]);
  const eligibleIds = useMemo(
    () => new Set(allReaders.filter((reader) => canExtendReader(reader)).map((reader) => reader.id)),
    [allReaders],
  );
  const selectedIds = useMemo(
    () => (selection.scope === selectionScope ? selection.ids.filter((id) => eligibleIds.has(id)) : []),
    [selection, selectionScope, eligibleIds],
  );
  const selectedSet = new Set(selectedIds);
  const filteredEligibleIds = readers.filter((reader) => eligibleIds.has(reader.id)).map((reader) => reader.id);
  const filteredSelectedCount = filteredEligibleIds.filter((id) => selectedSet.has(id)).length;
  const expiredCount = allReaders.filter((reader) => reader.status === 'expired' && eligibleIds.has(reader.id)).length;
  const unsignedCount = eligibleIds.size;

  const toggleReader = (reader: ReadingAssignment) => {
    const next = selectedSet.has(reader.id) ? selectedIds.filter((id) => id !== reader.id) : [...selectedIds, reader.id];
    setSelection({ scope: selectionScope, ids: next });
  };

  const toggleAllFiltered = () => {
    const allSelected = filteredEligibleIds.length > 0 && filteredSelectedCount === filteredEligibleIds.length;
    const filtered = new Set(filteredEligibleIds);
    const next = allSelected
      ? selectedIds.filter((id) => !filtered.has(id))
      : [...new Set([...selectedIds, ...filteredEligibleIds])];
    setSelection({ scope: selectionScope, ids: next });
  };

  const requestBulkExtend = (scope: BulkExtendScope) => {
    if (!detail) return;
    const count = scope === 'selected' ? selectedIds.length : scope === 'expired' ? expiredCount : unsignedCount;
    onExtend({
      kind: 'bulk',
      publicationId: detail.publication.id,
      scope,
      count,
      ...(scope === 'selected' ? { readingIds: selectedIds } : {}),
    });
  };

  const totalPages = Math.max(1, Math.ceil(readers.length / pageSize));
  // Si el filtro o una recarga dejan menos páginas, se muestra la última que exista.
  const currentPage = Math.min(page, totalPages);
  const pageReaders = readers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const targetOptions = useMemo<SearchableOption[]>(() => {
    if (assignMode === 'area') {
      return areas.map((area) => ({ value: area.area, label: `${area.area} (${area.total})` }));
    }
    if (assignMode === 'user') {
      return users.map((user) => ({ value: user.user_id, label: user.full_name, hint: user.area ?? 'Sin área' }));
    }
    return [];
  }, [assignMode, areas, users]);

  const assignPayload = (): AssignReadersPayload => {
    if (assignMode === 'area') return { mode: 'area', area: assignTarget };
    if (assignMode === 'user') return { mode: 'users', user_ids: [assignTarget] };
    return { mode: 'all' };
  };

  const publication = detail?.publication ?? null;
  const total = detail?.readers.length ?? 0;
  const count = (value: AcknowledgementStatus) => detail?.readers.filter((reader) => reader.status === value).length ?? 0;
  const statusOptions: Array<StatusChipOption<StatusFilter>> = STATUS_FILTERS.map((option) => ({
    ...option,
    count: option.value === 'all' ? total : count(option.value),
  }));

  return (
    <DrawerShell
      open={open}
      onClose={onClose}
      widthClass="max-w-3xl"
      title={publication?.title_snapshot ?? 'Lectura'}
      subtitle={
        publication
          ? `${publication.pages_total} pág. · mín. ${publication.min_seconds_per_page} s/pág · publicada ${formatStamp(publication.published_at)}${
              publication.published_by_name ? ` por ${publication.published_by_name}` : ''
            }`
          : 'Cargando…'
      }
    >
      {!publication ? (
        <div className="flex justify-center py-16">
          <Loader2 size={22} className="animate-spin text-[var(--unilabor-neutral)]" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${publication.status === 'open' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
              {publication.status === 'open' ? 'Abierta' : `Cerrada ${formatStamp(publication.closed_at)}`}
            </span>
            <div className="min-w-[140px] flex-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[rgba(0,65,106,0.08)]">
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${signedPercent(publication)}%` }} />
              </div>
            </div>
            <span className="text-xs font-bold text-[var(--color-brand-700)]">{signedPercent(publication)}% firmado</span>
            {publication.status === 'open' ? (
              <button
                type="button"
                onClick={() => onClosePublication(publication)}
                title="Cerrar la publicación: no admite lectores nuevos"
                className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(0,65,106,0.15)] px-3 py-1.5 text-xs font-semibold text-[var(--unilabor-neutral)] hover:bg-[rgba(0,65,106,0.05)]"
              >
                <Lock size={13} /> Cerrar
              </button>
            ) : null}
          </div>

          {publication.status === 'open' ? (
            <div className="flex flex-wrap items-end gap-2 rounded-xl bg-[rgba(0,65,106,0.04)] p-3">
              <label className="text-xs font-semibold text-[var(--unilabor-neutral)]">
                Asignar a
                <select
                  value={assignMode}
                  onChange={(event) => {
                    setAssignMode(event.target.value as AssignMode);
                    setAssignTarget('');
                  }}
                  className="mt-1 block h-[42px] rounded-xl border border-[rgba(0,65,106,0.15)] bg-white px-3 text-sm text-[var(--color-brand-700)]"
                >
                  <option value="all">Todos los colaboradores</option>
                  <option value="area">Un área</option>
                  <option value="user">Un colaborador</option>
                </select>
              </label>
              {/* Siempre montado (solo se deshabilita) para que el bloque no salte al cambiar el modo. */}
              <div className={`w-72 max-w-full text-xs font-semibold text-[var(--unilabor-neutral)] ${assignMode === 'all' ? 'opacity-40' : ''}`}>
                <span className="mb-1 block">{TARGET_LABEL[assignMode]}</span>
                <SearchableSelect
                  value={assignTarget}
                  options={targetOptions}
                  onChange={setAssignTarget}
                  disabled={assignMode === 'all'}
                  clearable={false}
                  placeholder="Selecciona…"
                  searchPlaceholder={assignMode === 'user' ? 'Buscar colaborador…' : 'Buscar área…'}
                />
              </div>
              <button
                type="button"
                disabled={assigning || (assignMode !== 'all' && !assignTarget)}
                onClick={() => onAssign(assignPayload())}
                className="inline-flex h-[42px] items-center gap-1.5 rounded-full bg-[var(--color-brand-700)] px-5 text-xs font-semibold text-white disabled:opacity-60"
              >
                {assigning ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />} Asignar
              </button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[200px] flex-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--unilabor-neutral)]" />
              <input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Buscar colaborador o área"
                aria-label="Buscar colaborador o área"
                className="w-full rounded-xl border border-[rgba(0,65,106,0.15)] bg-white py-1.5 pl-8 pr-3 text-sm text-[var(--unilabor-ink)] outline-none focus:border-[var(--color-brand-300)]"
              />
            </label>
            <span className="text-xs tabular-nums text-[var(--unilabor-neutral)]">
              {readers.length} de {total}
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

          {publication.status === 'open' ? (
            <ReadingBulkExtendBar
              filteredEligibleCount={filteredEligibleIds.length}
              filteredSelectedCount={filteredSelectedCount}
              selectedCount={selectedIds.length}
              expiredCount={expiredCount}
              unsignedCount={unsignedCount}
              onToggleAll={toggleAllFiltered}
              onExtend={requestBulkExtend}
            />
          ) : null}

          {total === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--unilabor-neutral)]">Aún no hay lectores asignados.</p>
          ) : readers.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--unilabor-neutral)]">Ningún lector coincide con el filtro.</p>
          ) : (
            <ul className="space-y-2">
              {pageReaders.map((reader) => (
                <ReadingReaderRow
                  key={reader.id}
                  reader={reader}
                  publicationOpen={publication.status === 'open'}
                  selected={selectedSet.has(reader.id)}
                  onToggleSelected={toggleReader}
                  onExtend={(target) => onExtend({ kind: 'one', reader: target })}
                  onCancel={onCancelReader}
                  onOpenSignedCopy={onOpenSignedCopy}
                />
              ))}
            </ul>
          )}

          {readers.length > PAGE_SIZE_OPTIONS[0]! ? (
            <Pagination
              compact
              page={currentPage}
              totalPages={totalPages}
              total={readers.length}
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
    </DrawerShell>
  );
};
