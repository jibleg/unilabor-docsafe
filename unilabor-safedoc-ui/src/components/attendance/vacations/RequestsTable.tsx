import { Eye, FileText, Undo2 } from 'lucide-react';
import type { VacationRequestItem } from '../../../types/vacations';
import { iconButtonClass, thClass } from '../employees/ui';
import { TIER_LABELS, fmtDate, seniorityText, statusClass, statusLabel } from './vacationFormat';

interface RequestsTableProps {
  items: VacationRequestItem[];
  showEmployee?: boolean;
  /** Abre el detalle: con él, el folio y el nombre también son botones. */
  onOpen?: (item: VacationRequestItem) => void;
  onPdf?: (item: VacationRequestItem) => void;
  onCancel?: (item: VacationRequestItem) => void;
  empty?: string;
  /** Sin la columna de fecha de recepcion (paneles angostos). */
  compact?: boolean;
  /** Hoy ('YYYY-MM-DD'): con el y `showEmployee` se muestra la antigüedad en años. */
  today?: string;
}

const openLinkClass =
  'rounded-sm text-left hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-700)]';

/** Tabla de solicitudes y cambios (bandeja de RH, ficha del colaborador y Mis vacaciones). */
export const RequestsTable = ({ items, showEmployee = false, onOpen, onPdf, onCancel, empty = 'Sin solicitudes.', compact = false, today }: RequestsTableProps) => (
  <div className="overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead className="border-b border-[rgba(15,23,42,0.08)]">
        <tr>
          <th className={thClass}>Folio</th>
          {showEmployee ? <th className={thClass}>Colaborador</th> : null}
          {showEmployee ? <th className={thClass} title="Fecha de inicio laboral">Ingreso</th> : null}
          {showEmployee && today ? <th className={thClass} title="Años cumplidos desde la fecha de ingreso">Antigüedad</th> : null}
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
            <td colSpan={(showEmployee ? 9 : 7) + (showEmployee && today ? 1 : 0) - (compact ? 1 : 0)} className="px-4 py-6 text-center text-sm text-[var(--unilabor-neutral)]">
              {empty}
            </td>
          </tr>
        ) : null}
        {items.map((item) => (
          <tr key={item.id} className="border-b border-[rgba(15,23,42,0.05)] align-top">
            <td className="whitespace-nowrap px-4 py-2 font-mono text-xs">
              {onOpen && item.folio ? (
                <button type="button" className={openLinkClass} title="Abrir solicitud" aria-label={`Abrir solicitud ${item.folio}`} onClick={() => onOpen(item)}>
                  {item.folio}
                </button>
              ) : (
                item.folio ?? '—'
              )}
            </td>
            {showEmployee ? (
              <td className="px-4 py-2">
                {onOpen ? (
                  <button
                    type="button"
                    className={`block max-w-[16rem] truncate font-semibold text-[var(--unilabor-ink)] ${openLinkClass}`}
                    title={item.employee.full_name}
                    aria-label={`Abrir solicitud de ${item.employee.full_name}`}
                    onClick={() => onOpen(item)}
                  >
                    {item.employee.full_name}
                  </button>
                ) : (
                  <p className="max-w-[16rem] truncate font-semibold text-[var(--unilabor-ink)]" title={item.employee.full_name}>{item.employee.full_name}</p>
                )}
                <p className="text-xs text-[var(--unilabor-neutral)]">
                  {[item.employee.position, item.employee.branch_name].filter(Boolean).join(' · ')}
                </p>
              </td>
            ) : null}
            {showEmployee ? <td className="whitespace-nowrap px-4 py-2 text-xs">{fmtDate(item.employee.hire_date)}</td> : null}
            {showEmployee && today ? <td className="whitespace-nowrap px-4 py-2 text-xs font-semibold">{item.employee.hire_date ? seniorityText(item.employee.hire_date, today) : '—'}</td> : null}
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
              <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusClass(item)}`}>{statusLabel(item)}</span>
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
                {onCancel && item.status === 'submitted' && !item.partially_resolved ? (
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
