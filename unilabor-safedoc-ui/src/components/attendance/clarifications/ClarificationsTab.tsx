import { useState } from 'react';
import { listClarifications, type Clarification } from '../../../api/service.api-my-attendance';
import { usePaginatedList } from '../../../hooks/usePaginatedList';
import { useHasPermission } from '../../../utils/permissions';
import { Pagination } from '../../Pagination';
import { inputClass, thClass } from '../employees/ui';
import { TabStatus } from '../settings/TabStatus';
import { formatDate, formatDateTime } from '../shared/format';
import { ClarificationDrawer } from './ClarificationDrawer';
import { KIND_LABEL, requestedTimes } from './clarificationHelpers';
import { StatusPill } from './ClarificationSummary';

const PAGE_SIZE = 30;

/** Aclaraciones que piden los colaboradores desde Mi asistencia. */
export const ClarificationsTab = ({ onResolved }: { onResolved: () => void }) => {
  const canResolve = useHasPermission('ATTENDANCE.INCIDENTS.AUTHORIZE');
  const [status, setStatus] = useState('pending');
  const [error, setError] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const list = usePaginatedList<Clarification>(
    async ({ page, limit, filters }) => {
      const result = await listClarifications({ status: filters.status, page, limit });
      setError(false);
      return result;
    },
    { pageSize: PAGE_SIZE, filters: { status }, onError: () => setError(true) },
  );

  return (
    <div className="space-y-4">
      <select aria-label="Estado" className={`${inputClass} h-[42px] sm:!w-56`} value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="pending">En revisión</option>
        <option value="accepted">Aceptadas</option>
        <option value="rejected">Rechazadas</option>
        <option value="">Todas</option>
      </select>
      {list.items.length === 0 && (list.loading || error) ? (
        <TabStatus loading={list.loading} error={error} onRetry={list.reload} label="Cargando aclaraciones…" />
      ) : list.items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[rgba(15,23,42,0.2)] p-10 text-center text-sm text-slate-500">
          {status === 'pending' ? 'No hay aclaraciones por responder.' : 'No hay aclaraciones.'}
        </p>
      ) : (
        <div className={`overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/90 ${list.loading ? 'opacity-60' : ''}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[rgba(15,23,42,0.08)]">
                <tr>{['Colaborador', 'Día', 'Motivo', 'Enviada', 'Estado'].map((label) => <th key={label} className={thClass}>{label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-[rgba(15,23,42,0.06)]">
                {list.items.map((item) => (
                  <tr key={item.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpenId(item.id)}>
                    <td className="whitespace-nowrap px-4 py-3">
                      <button type="button" className="font-semibold text-[var(--color-brand-700)] hover:underline" onClick={(event) => { event.stopPropagation(); setOpenId(item.id); }}>{item.employee.full_name}</button>
                      <span className="block text-xs text-slate-500">{item.employee.branch_name}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{formatDate(item.work_date)}</td>
                    <td className="whitespace-nowrap px-4 py-3">{KIND_LABEL[item.kind]}<span className="block text-xs text-slate-500">{requestedTimes(item)}</span></td>
                    <td className="whitespace-nowrap px-4 py-3">{formatDateTime(item.created_at)}</td>
                    <td className="px-4 py-3"><StatusPill status={item.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={list.page} totalPages={list.pagination.totalPages} total={list.pagination.total} pageSize={PAGE_SIZE} onPageChange={list.setPage} loading={list.loading} />
        </div>
      )}
      <ClarificationDrawer
        id={openId}
        canResolve={canResolve}
        onClose={() => setOpenId(null)}
        onResolved={() => {
          setOpenId(null);
          list.reload();
          onResolved();
        }}
      />
    </div>
  );
};
