import { Check, Power, PowerOff, Pencil, UserRound } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import type { AttendanceEmployee } from '../../../api/service.api-attendance-employees';
import { formatDate } from '../shared/format';
import { seniorityText } from '../vacations/vacationFormat';
import { FaceThumb } from './FaceThumb';
import { ReadinessIcons } from './ReadinessIcons';
import { iconButtonClass, thClass } from './ui';

interface Props {
  employees: AttendanceEmployee[];
  canWrite: boolean;
  onToggle: (employee: AttendanceEmployee) => void;
  onEdit: (employee: AttendanceEmployee) => void;
  /** Hoy ('YYYY-MM-DD') para los años de antigüedad; por omisión, la fecha de México. */
  today?: string;
}

const todayInMexico = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });

const CurpBadge = ({ captured }: { captured: boolean }) => (
  <span
    className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 py-px text-[10px] font-semibold ${captured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}
  >
    {captured ? <><Check size={10} aria-hidden="true" /> Con CURP</> : 'Sin CURP'}
  </span>
);

export const EmployeesTable = ({ employees, canWrite, onToggle, onEdit, today = todayInMexico() }: Props) => {
  // La ficha recibe los filtros de la lista para volver a ella tal como estaba.
  const { search } = useLocation();
  const fromList = { listSearch: search };
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] text-left">
        <thead className="border-b border-[rgba(15,23,42,0.08)] bg-[rgba(241,245,249,0.96)]">
          <tr>
            <th className={thClass}>Colaborador</th>
            <th className={thClass}>Sucursal</th>
            <th className={thClass}>N.º empleado</th>
            <th className={thClass}>Ingreso</th>
            <th className={thClass} title="Años cumplidos desde la fecha de ingreso">Antigüedad</th>
            <th className={thClass}>Listo para checar</th>
            <th className={`${thClass} text-right`}>Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[rgba(15,23,42,0.08)]">
          {employees.map((employee) => (
            <tr key={employee.id} className={`align-top hover:bg-[color-mix(in_srgb,var(--color-brand-200)_12%,transparent)] ${employee.is_enabled ? '' : 'opacity-75'}`}>
              <td className="px-4 py-3">
                <div className="flex items-start gap-3">
                  <FaceThumb employee={employee} />
                  <div className="min-w-0">
                    <Link
                      to={`/attendance/employees/${employee.id}`}
                      state={fromList}
                      title={employee.full_name}
                      className="block max-w-[16rem] truncate whitespace-nowrap text-sm font-semibold text-[var(--color-brand-700)] hover:underline"
                    >
                      {employee.full_name}
                    </Link>
                    <p className="text-xs text-[var(--unilabor-neutral)]">
                      {[employee.employee_code, employee.area, employee.position].filter(Boolean).join(' · ')}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <CurpBadge captured={employee.curp_masked !== null} />
                      {!employee.is_enabled ? <span className="badge badge-ghost badge-xs">No habilitado</span> : null}
                    </div>
                  </div>
                </div>
              </td>
              <td className="px-4 py-3 text-sm">{employee.branch_name ?? <span className="text-[var(--unilabor-neutral)]">—</span>}</td>
              <td className="px-4 py-3 text-sm font-mono">{employee.device_employee_number ?? <span className="text-[var(--unilabor-neutral)]">—</span>}</td>
              <td className="whitespace-nowrap px-4 py-3 text-sm">{formatDate(employee.hire_date)}</td>
              <td className="whitespace-nowrap px-4 py-3 text-sm">
                {employee.hire_date ? seniorityText(employee.hire_date, today) : <span className="text-[var(--unilabor-neutral)]">—</span>}
              </td>
              <td className="px-4 py-3">
                {employee.is_enabled ? <ReadinessIcons employee={employee} /> : <span className="text-xs text-[var(--unilabor-neutral)]">Sin habilitar</span>}
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center justify-end gap-1">
                  <Link to={`/attendance/employees/${employee.id}`} state={fromList} className={iconButtonClass} aria-label={`Ficha de ${employee.full_name}`} title="Ver ficha del colaborador">
                    <UserRound size={15} />
                  </Link>
                  {canWrite ? (
                    <>
                      <button type="button" className={iconButtonClass} aria-label={`Editar ${employee.full_name}`} title="Editar datos de asistencia" onClick={() => onEdit(employee)}>
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className={`${iconButtonClass} ${employee.is_enabled ? 'text-emerald-700' : 'text-[var(--unilabor-neutral)]'}`}
                        aria-pressed={employee.is_enabled}
                        aria-label={employee.is_enabled ? `Deshabilitar a ${employee.full_name}` : `Habilitar a ${employee.full_name}`}
                        title={employee.is_enabled ? 'Habilitado para checar (clic para deshabilitar)' : 'No habilitado para checar (clic para habilitar)'}
                        onClick={() => onToggle(employee)}
                      >
                        {employee.is_enabled ? <Power size={15} /> : <PowerOff size={15} />}
                      </button>
                    </>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
