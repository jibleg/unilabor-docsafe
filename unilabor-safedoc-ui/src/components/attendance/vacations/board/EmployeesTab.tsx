import { useEffect, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { listEmployees } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { Pagination } from '../../../Pagination';
import type { DefaultWorkdays, EmployeeSemesterRow, Paged } from '../../../../types/vacations';
import { notifyError } from '../../../../utils/notify';
import { cardClass, inputClass, thClass } from '../../employees/ui';
import { defaultWorkdaysText, fmtDate } from '../vacationFormat';
import { ScheduleAssignDrawer } from './ScheduleAssignDrawer';

interface EmployeesTabProps {
  semesterId: number;
  /** Año del semestre: el saldo que se muestra es el de ese año (cada año inicia en 0). */
  year: number;
  branchId: string;
  /** Puede programar turnos (Horarios): el aviso «Sin turno» abre el drawer para configurarlo. */
  canEditSchedule: boolean;
  /** Supuesto para quien no tiene turno (del resumen del semestre). */
  defaultWorkdays: DefaultWorkdays | null;
  today: string;
  reloadKey: number;
  onOpenEmployee: (employeeId: number) => void;
  onChanged: () => void;
}

const PAGE_SIZES = [30, 50, 70];

export const Toggle = ({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) => (
  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--unilabor-ink)]">
    <input
      type="checkbox"
      role="switch"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      className="h-4 w-8 cursor-pointer appearance-none rounded-full bg-slate-300 transition before:block before:h-4 before:w-4 before:rounded-full before:bg-white before:shadow before:transition checked:bg-[var(--color-brand-600)] checked:before:translate-x-4"
    />
    {label}
  </label>
);

/** Colaboradores del semestre: derecho, cupo, usado, libre, saldo del año y datos que faltan (puesto principal y fecha de ingreso se editan en la ficha). */
export const EmployeesTab = ({ semesterId, year, branchId, canEditSchedule, defaultWorkdays, today, reloadKey, onOpenEmployee, onChanged }: EmployeesTabProps) => {
  const assumed = defaultWorkdaysText(defaultWorkdays);
  const [search, setSearch] = useState('');
  const [missing, setMissing] = useState(false);
  const [withoutRequest, setWithoutRequest] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(30);
  const [result, setResult] = useState<(Paged<EmployeeSemesterRow> & { computed: boolean }) | null>(null);
  const [loading, setLoading] = useState(false);
  const [localReload, setLocalReload] = useState(0);
  const [scheduleFor, setScheduleFor] = useState<{ id: number; name: string } | null>(null);
  const refresh = () => {
    setLocalReload((value) => value + 1);
    onChanged();
  };
  const [scope, setScope] = useState(`${semesterId}|${branchId}`);
  // Al cambiar de semestre o sucursal se vuelve a la primera pagina (ajuste durante el render).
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
      listEmployees({ semester_id: semesterId, branch_id: branchId, search: search.trim(), only_missing_data: missing, only_without_request: withoutRequest, page, limit })
        .then((data) => active && setResult(data))
        .catch((err) => active && notifyError(getApiErrorMessage(err, 'No se pudieron cargar los colaboradores.')))
        .finally(() => active && setLoading(false));
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [semesterId, branchId, search, missing, withoutRequest, page, limit, reloadKey, localReload]);

  return (
    <div className={cardClass}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input className={`${inputClass} max-w-xs`} placeholder="Buscar colaborador…" value={search} onChange={(event) => withReset(setSearch)(event.target.value)} />
        <Toggle checked={missing} onChange={withReset(setMissing)} label="Solo con datos faltantes" />
        <Toggle checked={withoutRequest} onChange={withReset(setWithoutRequest)} label="Solo sin solicitud" />
        {loading ? <Loader2 size={16} className="animate-spin text-[var(--unilabor-neutral)]" aria-hidden="true" /> : null}
      </div>
      {result && !result.computed ? (
        <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">RH aún no calcula las vacaciones de este semestre: el cupo que se muestra es una proyección. Se fija con «Calcular vacaciones» (pestaña Semestre).</p>
      ) : null}
      {/* Desplazamiento propio con altura de la ventana: el encabezado queda fijo al bajar. */}
      <div className="max-h-[calc(100vh-16rem)] min-h-[16rem] overflow-auto">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_rgba(15,23,42,0.08)]">
            <tr>
              <th className={thClass}>Colaborador</th>
              <th className={thClass}>Ingreso</th>
              <th className={thClass}>Antig.</th>
              <th className={thClass}>Derecho</th>
              <th className={thClass}>Cupo</th>
              <th className={thClass}>Usado</th>
              <th className={thClass}>Análisis</th>
              <th className={thClass} title="Días colectivos (Semana Santa…) que le descuentan, aparte del cupo (aplicados o no)">Colect.</th>
              <th className={thClass}>Libre</th>
              <th className={thClass} title={`Días de ${year} que le quedan (cupos de los dos semestres menos usado y en análisis)`}>Saldo {year}</th>
              <th className={thClass}>Solic.</th>
            </tr>
          </thead>
          <tbody>
            {(result?.data ?? []).map((row) => (
              <tr key={row.employee_id} className="cursor-pointer border-b border-[rgba(15,23,42,0.05)] hover:bg-[color-mix(in_srgb,var(--color-brand-200)_15%,transparent)]" onClick={() => onOpenEmployee(row.employee_id)}>
                <td className="px-4 py-2">
                  <p className="flex items-center gap-1 font-semibold">
                    {row.full_name}
                    {row.privileged ? <ShieldCheck size={13} className="text-violet-700" aria-label="Con privilegio" /> : null}
                  </p>
                  <p className="text-xs text-[var(--unilabor-neutral)]">
                    {row.branch_name ?? 'Sin sucursal'}
                    {!row.has_schedule ? (
                      canEditSchedule ? (
                        <button
                          type="button"
                          className="ml-1 rounded-full bg-amber-100 px-1.5 py-px text-[10px] font-semibold text-amber-800 hover:bg-amber-200"
                          title={`Sin turno: se supone ${assumed}. Clic para configurar su turno.`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setScheduleFor({ id: row.employee_id, name: row.full_name });
                          }}
                        >
                          Sin turno
                        </button>
                      ) : (
                        <span className="ml-1 rounded-full bg-amber-100 px-1.5 py-px text-[10px] font-semibold text-amber-800" title={`Sin turno: se supone ${assumed}`}>Sin turno</span>
                      )
                    ) : null}
                  </p>
                </td>
                <td className="px-4 py-2 text-xs">
                  {row.hire_date ? fmtDate(row.hire_date) : <span className="text-amber-700">Sin fecha</span>}
                </td>
                <td className="px-4 py-2 text-xs">{row.seniority_years}</td>
                <td className="px-4 py-2 text-xs">{row.annual_entitlement}</td>
                <td className="px-4 py-2 text-xs" title={row.projected ? 'Proyección: se fija con «Calcular vacaciones»' : undefined}>
                  {row.quota_days + row.carried_in_days + row.adjustment_days + row.transfer_days}
                  {row.projected ? <span className="text-[var(--unilabor-neutral)]">*</span> : null}
                </td>
                <td className="px-4 py-2 text-xs">{row.used_days}</td>
                <td className="px-4 py-2 text-xs">{row.pending_days}</td>
                <td className="px-4 py-2 text-xs">{row.collective_days}</td>
                <td className="px-4 py-2 text-xs font-bold">{row.eligible ? row.available_days : '—'}</td>
                <td className="px-4 py-2 text-xs font-semibold">{row.year_balance}</td>
                <td className="px-4 py-2 text-xs">{row.requests}</td>
              </tr>
            ))}
            {result && result.data.length === 0 ? (
              <tr><td colSpan={11} className="px-4 py-6 text-center text-sm text-[var(--unilabor-neutral)]">Sin colaboradores con estos filtros.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {result && result.pagination.total > 30 ? (
        <div className="mt-3">
          <Pagination page={result.pagination.page} totalPages={result.pagination.pages} total={result.pagination.total} pageSize={limit} onPageChange={setPage} pageSizeOptions={PAGE_SIZES} onPageSizeChange={withReset(setLimit)} />
        </div>
      ) : null}
      {scheduleFor ? (
        <ScheduleAssignDrawer
          employee={scheduleFor}
          today={today}
          onClose={() => setScheduleFor(null)}
          onSaved={() => {
            setScheduleFor(null);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
};
