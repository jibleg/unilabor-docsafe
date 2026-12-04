import { useState } from 'react';
import { CheckCircle2, ChevronDown, Download } from 'lucide-react';
import type { MyReading } from '../../../types/models';
import { formatStamp } from '../../../pages/QualityReadingRoomPage.helpers';
import { Pagination } from '../../Pagination';
import { qCard, rise } from '../ui/qualityStyles';

interface MyReadingsSignedTableProps {
  readings: MyReading[];
  open: boolean;
  onToggle: () => void;
  onOpenSignedCopy: (reading: MyReading) => void;
}

const PAGE_SIZE_OPTIONS = [30, 50, 70];

const formatDuration = (seconds: number): string => {
  if (seconds <= 0) return '—';
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

/** Historial de lecturas firmadas, plegable, con su constancia. */
export const MyReadingsSignedTable = ({ readings, open, onToggle, onOpenSignedCopy }: MyReadingsSignedTableProps) => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0]!);
  const totalPages = Math.max(1, Math.ceil(readings.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const rows = readings.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <section className={`myv-rise overflow-hidden ${qCard}`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="group flex w-full items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-emerald-50/40"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-600/10 transition duration-300 group-hover:scale-110">
          <CheckCircle2 size={18} />
        </span>
        <span className="flex-1">
          <span className="block text-sm font-semibold tracking-tight text-slate-900">Firmadas</span>
          <span className="block text-[11px] text-slate-500">Tu historial de lecturas con su constancia</span>
        </span>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-emerald-700 ring-1 ring-emerald-600/15">{readings.length}</span>
        <ChevronDown size={18} className={`text-slate-400 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open ? (
        readings.length === 0 ? (
          <p className="border-t border-slate-100 px-5 py-6 text-center text-xs text-slate-500">Ninguna lectura firmada coincide.</p>
        ) : (
          <div className="border-t border-slate-100">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] table-fixed text-sm">
                <thead className="bg-slate-50/60 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5">Documento</th>
                    <th className="w-40 px-3 py-2.5">Firmó</th>
                    <th className="w-20 px-3 py-2.5 text-right">Páginas</th>
                    <th className="w-28 px-3 py-2.5 text-right">Tiempo</th>
                    <th className="w-32 px-5 py-2.5 text-right">Constancia</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((reading, index) => (
                    <tr key={reading.id} className="myv-rise transition-colors hover:bg-teal-50/40" style={rise(Math.min(index, 12), 0, 30)}>
                      <td className="px-5 py-2.5">
                        <p className="truncate font-medium text-slate-800" title={reading.document_title}>
                          {reading.document_title}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-500">{formatStamp(reading.signed_at)}</td>
                      <td className="px-3 py-2.5 text-right text-xs tabular-nums text-slate-700">{reading.pages_total}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right text-xs tabular-nums text-slate-500">{formatDuration(reading.active_seconds)}</td>
                      <td className="px-5 py-2.5 text-right">
                        {reading.has_signed_copy ? (
                          <button
                            type="button"
                            onClick={() => onOpenSignedCopy(reading)}
                            title="Ver constancia de lectura"
                            aria-label={`Ver constancia de ${reading.document_title}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200/80 bg-white/80 px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-50"
                          >
                            <Download size={13} /> Ver
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">En proceso</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {readings.length > PAGE_SIZE_OPTIONS[0]! ? (
              <div className="border-t border-slate-100 px-4 py-3">
                <Pagination
                  tone="quality"
                  page={currentPage}
                  totalPages={totalPages}
                  total={readings.length}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  pageSizeOptions={PAGE_SIZE_OPTIONS}
                  onPageSizeChange={(size) => {
                    setPageSize(size);
                    setPage(1);
                  }}
                />
              </div>
            ) : null}
          </div>
        )
      ) : null}
    </section>
  );
};
