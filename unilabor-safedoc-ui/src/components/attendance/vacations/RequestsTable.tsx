import { Eye, FileText, Undo2 } from 'lucide-react';
import type { VacationRequestItem } from '../../../types/vacations';
import { iconButtonClass, thClass } from '../employees/ui';
import { STATUS_CLASSES, STATUS_LABELS, TIER_LABELS, fmtDate } from './vacationFormat';

interface RequestsTableProps {
  items: VacationRequestItem[];
  showEmployee?: boolean;
  onOpen?: (item: VacationRequestItem) => void;
  onPdf?: (item: VacationRequestItem) => void;
  onCancel?: (item: VacationRequestItem) => void;
  empty?: string;
  /** Sin la columna de fecha de recepcion (paneles angostos). */
  compact?: boolean;
}

/** Tabla de solicitudes y cambios (bandeja de RH, ficha del colaborador y Mis vacaciones). */
export const RequestsTable = ({ items, showEmployee = false, onOpen, onPdf, onCancel, empty = 'Sin solicitudes.', compact = false }: RequestsTableProps) => (
  <div className="overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead className="border-b border-[rgba(0,65,106,0.08)]">
        <tr>
          <th className={thClass}>Folio</th>
          {showEmployee ? <th className={thClass}>Colaborador</th> : null}
          <th className={thClass}>Trámite</th>
          <th className={thClass}>Fechas</th>
          <th className={thClass}>Días</th>
          <th className={thClass}>Estado</th>
          {compact ? null : <th className={thClass}>Recibida</th>}
          <th className={`${thClass} text-right`}>Acciones</th>
        </tr>
      </thead>
      <tbody>
        {items.length === 0 ? (
          <tr>
            <td colSpan={(showEmployee ? 8 : 7) - (compact ? 1 : 0)} className="px-4 py-6 text-center text-sm text-[var(--unilabor-neutral)]">
              {empty}
            </td>
          </tr>
        ) : null}
        {items.map((item) => (
          <tr key={item.id} className="border-b border-[rgba(0,65,106,0.05)] align-top">
            <td className="whitespace-nowrap px-4 py-2 font-mono text-xs">{item.folio ?? '—'}</td>
            {showEmployee ? (
              <td className="px-4 py-2">
                <p className="font-semibold text-[var(--unilabor-ink)]">{item.employee.full_name}</p>
                <p className="text-xs text-[var(--unilabor-neutral)]">
                  {[item.employee.position, item.employee.branch_name].filter(Boolean).join(' · ')}
                </p>
              </td>
            ) : null}
            <td className="px-4 py-2 text-xs">
              {item.kind_label}
              {item.is_extemporaneous ? <span className="ml-1 rounded bg-slate-100 px-1 text-[10px]">fuera de ventana</span> : null}
              {item.window_tier ? (
                <span className="ml-1 rounded bg-sky-100 px-1 text-[10px] text-sky-800" title={TIER_LABELS[item.window_tier]}>
                  {item.window_tier === 1 ? '1.ª subv.' : '2.ª subv.'}
                </span>
              ) : null}
              {item.is_privileged ? <span className="ml-1 rounded bg-violet-100 px-1 text-[10px] text-violet-800">privilegio</span> : null}
            </td>
            <td className="whitespace-nowrap px-4 py-2 text-xs">
              {item.first_day === item.last_day ? fmtDate(item.first_day) : `${fmtDate(item.first_day)} – ${fmtDate(item.last_day)}`}
            </td>
            <td className="px-4 py-2 text-xs">
              {item.approved_days ?? item.requested_days}
              {item.warnings ? <span className="ml-1 text-amber-600" title={`${item.warnings} aviso(s)`}>⚠</span> : null}
            </td>
            <td className="px-4 py-2">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_CLASSES[item.status]}`}>{STATUS_LABELS[item.status]}</span>
              {item.status === 'submitted' && item.waiting_days > 0 ? (
                <p className="mt-0.5 text-[10px] text-[var(--unilabor-neutral)]">{item.waiting_days} día(s) esperando</p>
              ) : null}
            </td>
            {compact ? null : <td className="whitespace-nowrap px-4 py-2 text-xs">{fmtDate(item.submitted_at)}</td>}
            <td className="px-4 py-2">
              <div className="flex justify-end gap-1">
                {onOpen ? (
                  <button type="button" className={iconButtonClass} title="Abrir y resolver" onClick={() => onOpen(item)}>
                    <Eye size={15} aria-hidden="true" />
                  </button>
                ) : null}
                {onPdf && item.folio ? (
                  <button type="button" className={iconButtonClass} title="Ver REH-REG-016 en PDF" onClick={() => onPdf(item)}>
                    <FileText size={15} aria-hidden="true" />
                  </button>
                ) : null}
                {onCancel && item.status === 'submitted' ? (
                  <button type="button" className={iconButtonClass} title="Retirar la solicitud" onClick={() => onCancel(item)}>
                    <Undo2 size={15} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
