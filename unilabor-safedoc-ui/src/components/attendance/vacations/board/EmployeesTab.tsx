import { useEffect, useState } from 'react';
import { Check, Loader2, ShieldCheck } from 'lucide-react';
import { listEmployees, listPositionKeys } from '../../../../api/service.api-vacations';
import { patchAttendanceEmployee } from '../../../../api/service.api-attendance-employees';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { Pagination } from '../../../Pagination';
import type { EmployeeSemesterRow, Paged } from '../../../../types/vacations';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { cardClass, iconButtonClass, inputClass, thClass } from '../../employees/ui';
import type { SearchableOption } from '../../../SearchableSelect';
import { PrimaryPositionField } from './PrimaryPositionField';

interface EmployeesTabProps {
  semesterId: number;
  /** Año del semestre: el saldo que se muestra es el de ese año (cada año inicia en 0). */
  year: number;
  branchId: string;
  canManage: boolean;
  canEditHireDate: boolean;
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

const HireDateCell = ({ row, editable, onSaved }: { row: EmployeeSemesterRow; editable: boolean; onSaved: () => void }) => {
  const [value, setValue] = useState(row.hire_date ?? '');
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(row.hire_date ?? ''), [row.hire_date]);
  if (!editable) return <span>{row.hire_date ? row.hire_date.split('-').reverse().join('/') : <span className="text-amber-700">Sin fecha</span>}</span>;
  const save = async () => {
    setSaving(true);
    try {
      await patchAttendanceEmployee(row.employee_id, { hire_date: value || null });
      notifySuccess(`Fecha de ingreso de ${row.full_name} guardada.`);
      onSaved();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo guardar la fecha.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
      <input type="date" className={`${inputClass} max-w-[9rem] py-1 ${row.hire_date ? '' : 'border-amber-400'}`} value={value} onChange={(event) => setValue(event.target.value)} aria-label="Fecha de ingreso" />
      {value !== (row.hire_date ?? '') ? (
        <button type="button" className={iconButtonClass} title="Guardar fecha de ingreso" disabled={saving} onClick={() => void save()}>
          {saving ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
        </button>
      ) : null}
    </div>
  );
};

/** Colaboradores del semestre: puesto principal, derecho, cupo, usado, libre, saldo del año y datos que faltan. */
export const EmployeesTab = ({ semesterId, year, branchId, canManage, canEditHireDate, reloadKey, onOpenEmployee, onChanged }: EmployeesTabProps) => {
  const [search, setSearch] = useState('');
  const [missing, setMissing] = useState(false);
  const [withoutRequest, setWithoutRequest] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(30);
  const [result, setResult] = useState<(Paged<EmployeeSemesterRow> & { computed: boolean }) | null>(null);
  const [loading, setLoading] = useState(false);
  const [localReload, setLocalReload] = useState(0);
  const [positions, setPositions] = useState<SearchableOption[]>([]);
  useEffect(() => {
    void listPositionKeys()
      .then((list) => setPositions(list.map((item) => ({ value: String(item.id), label: item.label, hint: `${item.employees} con este puesto principal` }))))
      .catch(() => setPositions([]));
  }, [localReload]);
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
          <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_rgba(0,65,106,0.08)]">
            <tr>
              <th className={thClass}>Colaborador</th>
              <th className={thClass}>Puesto principal</th>
              <th className={thClass}>Ingreso</th>
              <th className={thClass}>Antig.</th>
              <th className={thClass}>Derecho</th>
              <th className={thClass}>Cupo</th>
              <th className={thClass}>Usado</th>
              <th className={thClass}>Análisis</th>
              <th className={thClass}>Libre</th>
              <th className={thClass} title={`Días de ${year} que le quedan (cupos de los dos semestres menos usado y en análisis)`}>Saldo {year}</th>
              <th className={thClass}>Solic.</th>
            </tr>
          </thead>
          <tbody>
            {(result?.data ?? []).map((row) => (
              <tr key={row.employee_id} className="cursor-pointer border-b border-[rgba(0,65,106,0.05)] hover:bg-[rgba(191,212,230,0.15)]" onClick={() => onOpenEmployee(row.employee_id)}>
                <td className="px-4 py-2">
                  <p className="flex items-center gap-1 font-semibold">
                    {row.full_name}
                    {row.privileged ? <ShieldCheck size={13} className="text-violet-700" aria-label="Con privilegio" /> : null}
                  </p>
                  <p className="text-xs text-[var(--unilabor-neutral)]">
                    {row.branch_name ?? 'Sin sucursal'}
                    {!row.has_schedule ? <span className="ml-1 text-amber-700" title="Sin turno: se supone lunes a viernes">· sin turno</span> : null}
                  </p>
                </td>
                <td className="px-4 py-2 text-xs">
                  <PrimaryPositionField
                    employeeId={row.employee_id}
                    employeeName={row.full_name}
                    positionId={row.primary_position_id}
                    positionLabel={row.position}
                    options={positions}
                    editable={canManage}
                    onSaved={refresh}
                  />
                </td>
                <td className="px-4 py-2 text-xs">
                  <HireDateCell row={row} editable={canEditHireDate} onSaved={refresh} />
                </td>
                <td className="px-4 py-2 text-xs">{row.seniority_years}</td>
                <td className="px-4 py-2 text-xs">{row.annual_entitlement}</td>
                <td className="px-4 py-2 text-xs" title={row.projected ? 'Proyección: se fija con «Calcular vacaciones»' : undefined}>
                  {row.quota_days + row.carried_in_days + row.adjustment_days}
                  {row.projected ? <span className="text-[var(--unilabor-neutral)]">*</span> : null}
                </td>
                <td className="px-4 py-2 text-xs">{row.used_days}</td>
                <td className="px-4 py-2 text-xs">{row.pending_days}</td>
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
    </div>
  );
};
