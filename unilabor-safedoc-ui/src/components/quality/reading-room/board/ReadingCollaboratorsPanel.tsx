import { useMemo, useState } from 'react';
import { ChevronRight, Search, Users, X } from 'lucide-react';
import type { BoardCollaborator } from '../../../../types/models';
import { matchesSearch } from '../../../../utils/search';
import { Pagination } from '../../../Pagination';
import { SearchableSelect } from '../../../SearchableSelect';
import { StatusLegend, StatusStackBar } from './StatusStackBar';
import {
  NO_AREA,
  SITUATION_META,
  compareByAttention,
  formatDay,
  openCount,
  relativeDeadline,
  signedRate,
  situationOf,
  type CollaboratorSituation,
} from './readingBoard.helpers';

export type SituationFilter = CollaboratorSituation | 'all';

interface ReadingCollaboratorsPanelProps {
  collaborators: BoardCollaborator[];
  area: string;
  situation: SituationFilter;
  onAreaChange: (area: string) => void;
  onSituationChange: (situation: SituationFilter) => void;
  onOpen: (userId: string) => void;
  /** Hora de referencia de los plazos relativos (cuando se generó el tablero). */
  referenceTime: number;
}

const PAGE_SIZE_OPTIONS = [30, 50, 70];
const SITUATIONS: SituationFilter[] = ['all', 'expired', 'due_soon', 'open', 'complete', 'none'];

/** Lista de colaboradores con su avance de lectura; el clic abre su detalle. */
export const ReadingCollaboratorsPanel = ({
  collaborators,
  area,
  situation,
  onAreaChange,
  onSituationChange,
  onOpen,
  referenceTime,
}: ReadingCollaboratorsPanelProps) => {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0]!);

  const areaOptions = useMemo(() => {
    const names = new Set(collaborators.map((person) => person.area?.trim() || NO_AREA));
    return [...names].sort((left, right) => left.localeCompare(right, 'es')).map((name) => ({ value: name, label: name }));
  }, [collaborators]);

  // Conteo por situación con el área y la búsqueda aplicadas, para los chips.
  const inScope = useMemo(
    () =>
      collaborators.filter(
        (person) =>
          (!area || (person.area?.trim() || NO_AREA) === area) &&
          matchesSearch(search, `${person.full_name} ${person.email} ${person.position ?? ''} ${person.area ?? ''}`),
      ),
    [collaborators, area, search],
  );
  const situationCounts = useMemo(() => {
    const counts: Record<SituationFilter, number> = { all: inScope.length, expired: 0, due_soon: 0, open: 0, complete: 0, none: 0 };
    for (const person of inScope) counts[situationOf(person.counts)] += 1;
    return counts;
  }, [inScope]);

  const visible = useMemo(
    () => inScope.filter((person) => situation === 'all' || situationOf(person.counts) === situation).sort(compareByAttention),
    [inScope, situation],
  );

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] max-w-sm flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--unilabor-neutral)]" />
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar colaborador o puesto"
            aria-label="Buscar colaborador o puesto"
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
        <div className="w-64 max-w-full">
          <SearchableSelect
            value={area}
            options={areaOptions}
            onChange={(value) => {
              onAreaChange(value);
              setPage(1);
            }}
            placeholder="Todas las áreas"
            emptyLabel="Todas las áreas"
            searchPlaceholder="Buscar área…"
          />
        </div>
        <span className="ml-auto">
          <StatusLegend />
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Situación">
        {SITUATIONS.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => {
              onSituationChange(value);
              setPage(1);
            }}
            className={`rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${
              situation === value ? 'bg-[var(--color-brand-700)] text-white' : 'border border-[rgba(0,65,106,0.15)] bg-white text-[var(--color-brand-700)]'
            }`}
          >
            {value === 'all' ? 'Todos' : SITUATION_META[value].label} ({situationCounts[value]})
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-[rgba(0,65,106,0.08)] bg-white/92 px-5 py-8 text-center">
          <Users className="mx-auto text-[var(--color-brand-500)]" size={28} />
          <p className="mt-2 text-sm text-[var(--unilabor-neutral)]">Ningún colaborador coincide con los filtros.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[rgba(0,65,106,0.08)] bg-white/92 shadow-sm">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-[rgba(0,65,106,0.04)] text-left text-[11px] font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
              <tr>
                <th className="px-4 py-2.5">Colaborador</th>
                <th className="px-3 py-2.5">Área</th>
                <th className="w-[26%] px-3 py-2.5">Avance</th>
                <th className="px-3 py-2.5 text-right">Sin firmar</th>
                <th className="px-3 py-2.5 text-right">Vencidas</th>
                <th className="px-3 py-2.5">Próximo plazo</th>
                <th className="px-3 py-2.5">Situación</th>
                <th className="w-8" aria-hidden />
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(0,65,106,0.06)]">
              {pageRows.map((person) => {
                const meta = SITUATION_META[situationOf(person.counts)];
                return (
                  <tr
                    key={person.user_id}
                    onClick={() => onOpen(person.user_id)}
                    className="cursor-pointer hover:bg-[rgba(0,65,106,0.03)]"
                  >
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpen(person.user_id);
                        }}
                        className="text-left font-semibold text-[var(--color-brand-700)] hover:underline"
                      >
                        {person.full_name}
                      </button>
                      <span className="block truncate text-[11px] text-[var(--unilabor-neutral)]">{person.position ?? person.email}</span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[var(--unilabor-ink)]">{person.area ?? NO_AREA}</td>
                    <td className="px-3 py-2.5">
                      {person.counts.total > 0 ? (
                        <span className="flex items-center gap-2">
                          <StatusStackBar counts={person.counts} height={8} label={person.full_name} />
                          <span className="w-20 shrink-0 text-right text-[11px] font-semibold tabular-nums text-[var(--color-brand-700)]">
                            {person.counts.signed}/{person.counts.total} · {signedRate(person.counts)}%
                          </span>
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--unilabor-neutral)]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{openCount(person.counts)}</td>
                    <td className={`px-3 py-2.5 text-right font-semibold tabular-nums ${person.counts.expired > 0 ? 'text-rose-700' : 'text-[var(--unilabor-neutral)]'}`}>
                      {person.counts.expired}
                    </td>
                    <td className="px-3 py-2.5 text-xs" title={person.next_deadline_at ? formatDay(person.next_deadline_at) : undefined}>
                      {person.next_deadline_at ? relativeDeadline(person.next_deadline_at, referenceTime) : '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.tone}`}>{meta.label}</span>
                    </td>
                    <td className="pr-3 text-[var(--unilabor-neutral)]">
                      <ChevronRight size={15} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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
            setPage(1);
          }}
        />
      ) : null}
    </div>
  );
};
