import { Fragment, useEffect, useState } from 'react';
import { Gift, Loader2 } from 'lucide-react';
import { listDayCards } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { Pagination } from '../../../Pagination';
import type { DayCardDay, DayCardRow, DayCardSemester, Paged } from '../../../../types/vacations';
import { notifyError } from '../../../../utils/notify';
import { cardClass, inputClass } from '../../employees/ui';
import { fmtDate } from '../vacationFormat';
import { Toggle } from './EmployeesTab';
import { cellsFor, columnsFor, type DayCell } from './dayCardLayout';

interface DayCardTabProps {
  semesterId: number;
  year: number;
  branchId: string;
  reloadKey: number;
  onOpenEmployee: (employeeId: number) => void;
}

const PAGE_SIZES = [30, 50, 70];
const HALVES = [1, 2] as const;
/** Mismos colores que el selector de semestre del encabezado. */
const HALF = {
  1: { color: '#1e73b4', tint: '#eaf2fa', name: 'Ene–Jun' },
  2: { color: '#7c3aed', tint: '#f3eefe', name: 'Jul–Dic' },
} as const;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const STATUS: Record<DayCardDay['status'], { label: string; className: string }> = {
  used: { label: 'Gozado', className: 'bg-emerald-700 text-white' },
  scheduled: { label: 'Programado', className: 'bg-emerald-200 text-emerald-900' },
  pending: { label: 'En análisis', className: 'bg-amber-300 text-amber-950' },
};

const shortDate = (date: string): string => `${Number(date.slice(8, 10))}/${MONTHS[Number(date.slice(5, 7)) - 1]}`;
const longDate = (date: string): string =>
  new Date(`${date}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const cellTitle = (cell: DayCell): string => {
  if (cell.kind === 'available') return 'Disponible';
  if (cell.kind === 'outside') return 'Fuera de su cupo';
  const { day } = cell;
  return [
    `${STATUS[day.status].label}: ${longDate(day.date)}`,
    day.amount < 1 ? 'medio día' : '',
    day.folio ? `Solicitud ${day.folio}` : '',
    cell.excess ? 'Excede su cupo del semestre' : '',
  ].filter(Boolean).join(' · ');
};

const Cell = ({ cell, half, first }: { cell: DayCell; half: 1 | 2; first: boolean }) => {
  const separator = first ? { borderLeft: `3px solid ${HALF[half].color}` } : undefined;
  const base = 'h-9 min-w-[3.25rem] px-0.5 text-center text-[10px] font-semibold leading-tight';
  if (cell.kind === 'outside') return <td className={`${base} bg-slate-50`} style={separator} title={cellTitle(cell)} />;
  if (cell.kind === 'available') {
    return (
      <td className={base} style={{ ...separator, backgroundColor: HALF[half].tint }} title={cellTitle(cell)}>
        <span className="inline-flex h-7 w-11 items-center justify-center rounded border border-dashed text-[11px]" style={{ borderColor: HALF[half].color, color: HALF[half].color }}>
          D
        </span>
      </td>
    );
  }
  return (
    <td className={base} style={separator} title={cellTitle(cell)}>
      <span className={`inline-flex h-7 w-11 items-center justify-center rounded ${STATUS[cell.day.status].className} ${cell.excess ? 'ring-2 ring-rose-600' : ''}`}>
        {shortDate(cell.day.date)}
        {cell.day.amount < 1 ? '½' : ''}
      </span>
    </td>
  );
};

const semesterOf = (row: DayCardRow, half: 1 | 2): DayCardSemester | undefined => row.semesters.find((item) => item.half === half);

/** Cupo del semestre para la cabecera de la fila: «10», «11 + 3» o «8 − 3» con arrastre, ajuste y movimientos. */
const quotaText = (semester: DayCardSemester | undefined): string => {
  if (!semester || !semester.eligible) return '—';
  const extra = semester.carried_in_days + semester.adjustment_days + semester.transfer_days;
  if (!extra) return String(semester.quota_days);
  return extra > 0 ? `${semester.quota_days} + ${extra}` : `${semester.quota_days} − ${-extra}`;
};

/**
 * Tarjeta de días: una fila por colaborador y una casilla por día de su cupo,
 * con el 1.er semestre en azul y el 2.º en violeta (como el tablero del sistema
 * anterior). Solo lectura: clic en el nombre abre la ficha.
 */
/** Columnas del año fijas junto a «Colaborador» (15rem): Usado y Libre, 3.5rem cada una. */
const YEAR_COLUMNS: ReadonlyArray<[string, string]> = [
  ['Usado', 'left-[15rem]'],
  ['Libre', 'left-[18.5rem]'],
];

export const DayCardTab = ({ semesterId, year, branchId, reloadKey, onOpenEmployee }: DayCardTabProps) => {
  const [search, setSearch] = useState('');
  const [missing, setMissing] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(30);
  const [result, setResult] = useState<(Paged<DayCardRow> & { year: number }) | null>(null);
  const [loading, setLoading] = useState(false);
  const [scope, setScope] = useState(`${semesterId}|${branchId}`);
  if (scope !== `${semesterId}|${branchId}`) {
    setScope(`${semesterId}|${branchId}`);
    setPage(1);
  }
  const withReset = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  useEffect(() => {
    let active = true;
    const handle = window.setTimeout(() => {
      setLoading(true);
      listDayCards({ semester_id: semesterId, branch_id: branchId, search: search.trim(), only_missing_data: missing, page, limit })
        .then((data) => active && setResult(data))
        .catch((err) => active && notifyError(getApiErrorMessage(err, 'No se pudo cargar la tarjeta de días.')))
        .finally(() => active && setLoading(false));
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [semesterId, branchId, search, missing, page, limit, reloadKey]);

  const rows = result?.data ?? [];
  const columns = { 1: columnsFor(rows, 1), 2: columnsFor(rows, 2) };
  const projectedHalves = HALVES.filter((half) => rows.some((row) => semesterOf(row, half)?.projected));

  return (
    <div className={cardClass}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input className={`${inputClass} max-w-xs`} placeholder="Buscar colaborador…" value={search} onChange={(event) => withReset(setSearch)(event.target.value)} />
        <Toggle checked={missing} onChange={withReset(setMissing)} label="Solo con datos faltantes" />
        {loading ? <Loader2 size={16} className="animate-spin text-[var(--unilabor-neutral)]" aria-hidden="true" /> : null}
        <div className="ml-auto flex flex-wrap items-center gap-3 text-[11px] text-[var(--unilabor-ink)]">
          {(Object.keys(STATUS) as Array<DayCardDay['status']>).map((key) => (
            <span key={key} className="inline-flex items-center gap-1">
              <span className={`h-3 w-5 rounded ${STATUS[key].className}`} /> {STATUS[key].label}
            </span>
          ))}
          <span className="inline-flex items-center gap-1">
            <span className="flex h-3 w-5 items-center justify-center rounded border border-dashed border-slate-500 text-[8px]">D</span> Disponible
          </span>
          <span className="inline-flex items-center gap-1"><span className="h-3 w-5 rounded bg-slate-100" /> Fuera de su cupo</span>
          <span className="inline-flex items-center gap-1"><Gift size={12} className="text-emerald-700" aria-hidden="true" /> Descanso concedido (no descuenta)</span>
        </div>
      </div>
      {projectedHalves.length ? (
        <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Los cupos de {projectedHalves.map((half) => `${HALF[half].name} ${year}`).join(' y ')} son una proyección: RH aún no los calcula. Se fijan con «Calcular vacaciones» (pestaña Semestre).
        </p>
      ) : null}
      <div className="max-h-[calc(100vh-16rem)] min-h-[16rem] overflow-auto">
        <table className="border-separate border-spacing-0 text-left text-xs">
          <thead className="sticky top-0 z-20 bg-white">
            <tr>
              <th rowSpan={2} className="sticky left-0 z-30 w-[15rem] min-w-[15rem] max-w-[15rem] border-b border-[rgba(0,65,106,0.12)] bg-white px-3 py-2 font-semibold text-[var(--color-brand-700)]">
                Colaborador
              </th>
              <th colSpan={2} className="sticky left-[15rem] z-30 border-r border-[rgba(0,65,106,0.12)] bg-white px-2 py-1 text-center font-semibold text-[var(--color-brand-700)]">Año {year}</th>
              {HALVES.map((half) => (
                <th key={half} colSpan={columns[half]} className="px-2 py-1 text-center font-semibold text-white" style={{ backgroundColor: HALF[half].color }}>
                  {HALF[half].name} {year}
                </th>
              ))}
            </tr>
            <tr>
              {YEAR_COLUMNS.map(([label, offset], index) => (
                <th
                  key={label}
                  className={`sticky z-30 w-14 min-w-14 max-w-14 border-b border-[rgba(0,65,106,0.12)] bg-white px-2 py-1 text-center text-[10px] font-semibold text-[var(--color-brand-700)] ${offset} ${index === 1 ? 'border-r' : ''}`}
                >
                  {label}
                </th>
              ))}
              {HALVES.map((half) =>
                Array.from({ length: columns[half] }, (_, index) => (
                  <th
                    key={`${half}-${index}`}
                    className="border-b border-[rgba(0,65,106,0.12)] py-1 text-center text-[10px] font-semibold"
                    style={{ backgroundColor: HALF[half].tint, color: HALF[half].color, borderLeft: index === 0 ? `3px solid ${HALF[half].color}` : undefined }}
                  >
                    {index + 1}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.employee_id} className="group">
                <td className="sticky left-0 z-10 w-[15rem] min-w-[15rem] max-w-[15rem] border-b border-[rgba(0,65,106,0.06)] bg-white px-3 py-1 group-hover:bg-[#eff4f8]">
                  <button type="button" className="text-left font-semibold text-[var(--color-brand-700)] hover:underline" onClick={() => onOpenEmployee(row.employee_id)}>
                    {row.full_name}
                  </button>
                  <p className="text-[10px] text-[var(--unilabor-neutral)]">
                    {row.hire_date ? `Ingreso ${fmtDate(row.hire_date)}` : <span className="text-amber-700">Sin fecha de ingreso</span>}
                    {row.semesters.some((item) => item.eligible)
                      ? HALVES.map((half) => (
                          <span key={half} className="ml-1.5" style={{ color: HALF[half].color }} title={`Cupo ${HALF[half].name} (más arrastre o ajuste)`}>
                            {HALF[half].name}: {quotaText(semesterOf(row, half))}
                          </span>
                        ))
                      : row.hire_date
                        ? <span className="ml-1.5">· sin derecho aún</span>
                        : null}
                    {row.rest_days.length ? (
                      <span
                        className="ml-1.5 inline-flex items-center gap-0.5 text-emerald-700"
                        title={`Descanso concedido, no descuenta: ${row.rest_days.map((item) => shortDate(item.date)).join(', ')}`}
                      >
                        <Gift size={11} aria-hidden="true" /> {row.rest_days.length}
                      </span>
                    ) : null}
                  </p>
                </td>
                <td className="sticky left-[15rem] z-10 w-14 min-w-14 max-w-14 border-b border-[rgba(0,65,106,0.06)] bg-white px-2 text-center group-hover:bg-[#eff4f8]">
                  {row.year_used}
                </td>
                <td className="sticky left-[18.5rem] z-10 w-14 min-w-14 max-w-14 border-b border-r border-[rgba(0,65,106,0.12)] bg-white px-2 text-center font-bold text-[var(--color-brand-700)] group-hover:bg-[#eff4f8]">
                  {row.year_available}
                </td>
                {HALVES.map((half) => (
                  <Fragment key={half}>
                    {cellsFor(semesterOf(row, half), columns[half]).map((cell, index) => (
                      <Cell key={`${half}-${index}`} cell={cell} half={half} first={index === 0} />
                    ))}
                  </Fragment>
                ))}
              </tr>
            ))}
            {result && rows.length === 0 ? (
              <tr>
                <td colSpan={columns[1] + columns[2] + 3} className="px-3 py-6 text-center text-[var(--unilabor-neutral)]">Ningún colaborador coincide con el filtro.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {result && result.pagination.total > 30 ? (
        <div className="mt-3">
          <Pagination page={result.pagination.page} totalPages={result.pagination.pages} total={result.pagination.total} pageSize={limit} onPageChange={setPage} pageSizeOptions={PAGE_SIZES} onPageSizeChange={withReset(setLimit)} />
        </div>
      ) : null}
    </div>
  );
};
