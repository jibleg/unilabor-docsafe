import { useMemo, useState } from 'react';
import { ChevronRight, Search, Users, X } from 'lucide-react';
import type { BoardCollaborator } from '../../../../types/models';
import { matchesSearch } from '../../../../utils/search';
import { Pagination } from '../../../Pagination';
import { SearchableSelect } from '../../../SearchableSelect';
import { ReadingStatusChips, type ChipTone } from '../ReadingStatusChips';
import { qCard, qInput, rise } from '../../ui/qualityStyles';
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

// Color de cada situación en el grupo de filtros (mismo criterio que SITUATION_META).
const SITUATION_TONE: Record<SituationFilter, ChipTone> = {
  all: 'brand',
  expired: 'rose',
  due_soon: 'amber',
  open: 'sky',
  complete: 'emerald',
  none: 'slate',
};
const ROW_STAGGER = 12;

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
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar colaborador o puesto"
            aria-label="Buscar colaborador o puesto"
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

      <ReadingStatusChips
        ariaLabel="Situación"
        value={situation}
        onChange={(value) => {
          onSituationChange(value);
          setPage(1);
        }}
        options={SITUATIONS.map((value) => ({
          value,
          label: value === 'all' ? 'Todos' : SITUATION_META[value].label,
          count: situationCounts[value],
          tone: SITUATION_TONE[value],
        }))}
      />

      {visible.length === 0 ? (
        <div className={`${qCard} myv-rise flex flex-col items-center px-5 py-10 text-center`}>
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-600 ring-1 ring-teal-600/10">
            <Users size={26} />
          </span>
          <p className="mt-3 text-sm font-semibold text-slate-800">Sin resultados</p>
          <p className="mt-1 text-sm text-slate-500">Ningún colaborador coincide con los filtros.</p>
        </div>
      ) : (
        <div className={`${qCard} myv-rise overflow-x-auto`}>
          <table className="w-full min-w-[860px] text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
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
            <tbody className="divide-y divide-slate-100">
              {pageRows.map((person, index) => {
                const meta = SITUATION_META[situationOf(person.counts)];
                return (
                  <tr
                    key={person.user_id}
                    onClick={() => onOpen(person.user_id)}
                    className="myv-rise group cursor-pointer transition-colors hover:bg-teal-50/40"
                    style={rise(Math.min(index, ROW_STAGGER), 60, 30)}
                  >
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpen(person.user_id);
                        }}
                        className="text-left font-semibold text-slate-800 transition-colors group-hover:text-teal-800"
                      >
                        {person.full_name}
                      </button>
                      <span className="block truncate text-[11px] text-slate-500">{person.position ?? person.email}</span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-700">{person.area ?? NO_AREA}</td>
                    <td className="px-3 py-2.5">
                      {person.counts.total > 0 ? (
                        <span className="flex items-center gap-2">
                          <StatusStackBar counts={person.counts} height={8} label={person.full_name} />
                          <span className="w-20 shrink-0 text-right text-[11px] font-semibold tabular-nums text-teal-700">
                            {person.counts.signed}/{person.counts.total} · {signedRate(person.counts)}%
                          </span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{openCount(person.counts)}</td>
                    <td className={`px-3 py-2.5 text-right font-semibold tabular-nums ${person.counts.expired > 0 ? 'text-rose-700' : 'text-slate-400'}`}>
                      {person.counts.expired}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600" title={person.next_deadline_at ? formatDay(person.next_deadline_at) : undefined}>
                      {person.next_deadline_at ? relativeDeadline(person.next_deadline_at, referenceTime) : '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.tone}`}>{meta.label}</span>
                    </td>
                    <td className="pr-3 text-slate-400">
                      <ChevronRight size={15} className="transition group-hover:translate-x-0.5 group-hover:text-teal-600" />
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
          tone="quality"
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
