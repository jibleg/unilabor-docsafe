import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ImportColumn, ImportRow, VacationImportPreview } from '../../../../types/vacationImport';
import { matchesSearch } from '../../../../utils/search';
import { fmtDate } from '../vacationFormat';
import { countByLevel } from './importPlan';
import { LEVEL_STYLE, fmtDays, worstLevel } from './importUi';

type Filter = 'all' | 'issues' | 'error' | 'review';

const NUMERIC: Array<{ key: 'total' | 'holy_week' | 'h1' | 'h2'; label: string }> = [
  { key: 'total', label: 'Total' },
  { key: 'holy_week', label: 'S. Santa' },
  { key: 'h1', label: 'Ene–Jun' },
  { key: 'h2', label: 'Jul–Dic' },
];

/** Clase y tooltip de una celda segun las observaciones de su columna. */
const cellLook = (row: ImportRow, field: ImportColumn | 'row'): { className: string; title: string | undefined } => {
  const issues = row.issues.filter((issue) => issue.field === field);
  const level = worstLevel(issues.map((issue) => issue.level));
  return { className: level ? `${LEVEL_STYLE[level].cell} rounded-md` : '', title: issues.length ? issues.map((issue) => issue.message).join('\n') : undefined };
};

/** Paso 2: el contenido del archivo tal como se leyo, con las celdas observadas resaltadas. */
export const StepContent = ({ preview }: { preview: VacationImportPreview }) => {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const counts = useMemo(() => countByLevel(preview.rows), [preview.rows]);
  const withIssues = preview.rows.filter((row) => row.issues.length > 0).length;

  const rows = preview.rows.filter((row) => {
    if (query && !matchesSearch(`${row.name} ${row.email}`, query)) return false;
    if (filter === 'issues') return row.issues.length > 0;
    if (filter === 'error' || filter === 'review') return row.status === filter;
    return true;
  });

  const chips: Array<[Filter, string, number, string]> = [
    ['all', 'Todas', preview.rows.length, 'bg-slate-100 text-slate-700'],
    ['issues', 'Con observaciones', withIssues, 'bg-pink-100 text-pink-700'],
    ['error', 'Errores', counts.error, LEVEL_STYLE.error.chip],
    ['review', 'No cuadran', counts.review, LEVEL_STYLE.review.chip],
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {chips.map(([value, label, count, color]) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${color} ${filter === value ? 'ring-2 ring-pink-400 ring-offset-1' : 'opacity-80 hover:opacity-100'}`}
          >
            {label} <span className="rounded-full bg-white/70 px-1.5">{count}</span>
          </button>
        ))}
        <label className="relative ml-auto">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--unilabor-neutral)]" aria-hidden="true" />
          <input
            className="w-56 rounded-xl border border-[rgba(0,65,106,0.12)] bg-white py-1.5 pl-8 pr-3 text-sm outline-none focus:border-pink-300 focus:ring-2 focus:ring-pink-100"
            placeholder="Buscar colaborador"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      <p className="text-xs text-[var(--unilabor-neutral)]">
        Hoja «{preview.sheet_name}» · encabezados en la fila {preview.sheet_header_row} · pasa el cursor sobre una celda marcada para ver la observación.
      </p>

      <div className="max-h-[calc(100vh-24rem)] min-h-[16rem] overflow-auto rounded-2xl border border-[rgba(0,65,106,0.08)]">
        <table className="w-full text-xs">
          <thead className="sticky top-0 z-10 bg-white text-left text-[10px] uppercase text-[var(--unilabor-neutral)] shadow-sm">
            <tr>
              <th className="px-2 py-2">Fila</th>
              <th className="px-2">Colaborador</th>
              <th className="px-2">Correo</th>
              <th className="px-2">Ingreso</th>
              {NUMERIC.map((column) => <th key={column.key} className="px-2 text-right">{column.label}</th>)}
              <th className="px-2 text-right" title="(Ene–Jun + Jul–Dic) − (Total − Semana Santa)">Dif.</th>
              <th className="px-2">Estado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const level = worstLevel(row.issues.map((issue) => issue.level));
              const name = cellLook(row, 'name');
              const email = cellLook(row, 'email');
              const hire = cellLook(row, 'hire_date');
              const diff = cellLook(row, 'row');
              return (
                <tr key={row.row_number} className="border-t border-[rgba(0,65,106,0.05)] hover:bg-pink-50/40">
                  <td className="px-2 py-1.5 text-[var(--unilabor-neutral)]">{row.row_number}</td>
                  <td className="px-2"><span className={`px-1 ${name.className}`} title={name.title}>{row.name || '—'}</span></td>
                  <td className="px-2"><span className={`px-1 ${email.className}`} title={email.title}>{row.email || '—'}</span></td>
                  <td className="px-2"><span className={`px-1 ${hire.className}`} title={hire.title}>{row.hire_date ? fmtDate(row.hire_date) : '—'}</span></td>
                  {NUMERIC.map((column) => {
                    const look = cellLook(row, column.key);
                    const value = row.values[column.key];
                    return (
                      <td key={column.key} className="px-2 text-right">
                        <span className={`inline-block min-w-[2rem] px-1 ${look.className}`} title={look.title}>
                          {value === null ? row.raw[column.key] || '∅' : fmtDays(value)}
                        </span>
                      </td>
                    );
                  })}
                  <td className="px-2 text-right">
                    <span className={`px-1 font-semibold ${diff.className}`} title={diff.title}>
                      {row.difference === null ? '—' : row.difference === 0 ? '0' : row.difference > 0 ? `+${fmtDays(row.difference)}` : fmtDays(row.difference)}
                    </span>
                  </td>
                  <td className="px-2">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${level ? LEVEL_STYLE[level].chip : 'bg-emerald-100 text-emerald-700'}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${level ? LEVEL_STYLE[level].dot : 'bg-emerald-500'}`} />
                      {level ? LEVEL_STYLE[level].label : 'OK'}
                    </span>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 ? <tr><td colSpan={10} className="py-6 text-center text-[var(--unilabor-neutral)]">Sin filas con ese filtro.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  );
};
