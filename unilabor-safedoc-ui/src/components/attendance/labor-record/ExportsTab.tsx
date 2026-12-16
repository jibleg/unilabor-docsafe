import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { listLaborRecords, type RecordExport } from '../../../api/service.api-attendance-labor-record';
import { usePaginatedList } from '../../../hooks/usePaginatedList';
import { Pagination } from '../../Pagination';
import { secondaryButtonClass, thClass } from '../employees/ui';
import { TabStatus } from '../settings/TabStatus';
import { formatDate, formatDateTime } from '../shared/format';
import { DownloadButtons } from './DownloadButtons';
import { VerifyDrawer } from './VerifyDrawer';

const PAGE_SIZE = 30;

/** Documentos ya emitidos: se descargan tal como se generaron. */
export const ExportsTab = () => {
  const [error, setError] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const list = usePaginatedList<RecordExport>(
    async ({ page, limit }) => {
      const result = await listLaborRecords({ page, limit });
      setError(false);
      return result;
    },
    { pageSize: PAGE_SIZE, onError: () => setError(true) },
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" className={secondaryButtonClass} onClick={() => setVerifying(true)}><ShieldCheck size={16} aria-hidden /> Verificar archivo</button>
      </div>
      {list.items.length === 0 && (list.loading || error) ? (
        <TabStatus loading={list.loading} error={error} onRetry={list.reload} label="Cargando documentos…" />
      ) : list.items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[rgba(15,23,42,0.2)] p-10 text-center text-sm text-slate-500">Aún no hay documentos emitidos.</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/90">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[rgba(15,23,42,0.08)]">
                <tr>
                  {['Folio', 'Patrón', 'Periodo', 'Alcance', 'Emitido', 'Descargar'].map((label) => <th key={label} className={thClass}>{label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(15,23,42,0.06)]">
                {list.items.map((item) => (
                  <tr key={item.id}>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-[var(--color-brand-700)]">{item.folio}</td>
                    <td className="max-w-[220px] truncate px-4 py-3" title={item.employer_name}>{item.employer_name}</td>
                    <td className="whitespace-nowrap px-4 py-3">{formatDate(item.period_from)} – {formatDate(item.period_to)}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {item.employee_name ?? item.branch_name ?? 'Todas las sucursales'}
                      <span className="block text-xs text-slate-500">{item.people_count} {item.people_count === 1 ? 'persona' : 'personas'} · {item.day_count} días</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {formatDateTime(item.created_at)}
                      <span className="block text-xs text-slate-500">{item.created_by_name}</span>
                    </td>
                    <td className="px-4 py-3"><DownloadButtons record={item} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={list.page} totalPages={list.pagination.totalPages} total={list.pagination.total} pageSize={PAGE_SIZE} onPageChange={list.setPage} loading={list.loading} />
        </div>
      )}
      <VerifyDrawer open={verifying} onClose={() => setVerifying(false)} />
    </div>
  );
};
