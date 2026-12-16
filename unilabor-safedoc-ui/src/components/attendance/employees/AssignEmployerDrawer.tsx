import { useEffect, useMemo, useState } from 'react';
import { Building2, Loader2 } from 'lucide-react';
import { listAttendanceEmployees, type AttendanceEmployee } from '../../../api/service.api-attendance-employees';
import type { AttendanceBranch } from '../../../api/service.api-attendance-common';
import { assignEmployer, type Employer } from '../../../api/service.api-attendance-employers';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifySuccess } from '../../../utils/notify';
import { matchesSearch } from '../../../utils/search';
import { DateField } from '../../DateField';
import { DrawerShell } from '../schedule/DrawerShell';
import { formatDate } from '../shared/format';
import { Toggle } from '../shared/Toggle';
import { suggestedEmployerStart } from './employerStart';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from './ui';

interface Props {
  open: boolean;
  employers: Employer[];
  branches: AttendanceBranch[];
  onClose: () => void;
  onDone: () => void;
}

/** Todo el personal activo (el servidor entrega hasta 100 por página). */
const loadActive = async (): Promise<AttendanceEmployee[]> => {
  const result: AttendanceEmployee[] = [];
  for (let page = 1; ; page += 1) {
    const response = await listAttendanceEmployees({ page, limit: 100 });
    result.push(...response.data);
    if (page >= response.pagination.totalPages) return result;
  }
};

const fieldClass = `${inputClass} h-[42px]`;

/** Asigna el mismo patrón a varias personas desde una fecha. */
const AssignForm = ({ employers, branches, onClose, onDone, saving, setSaving }: Omit<Props, 'open'> & { saving: boolean; setSaving: (value: boolean) => void }) => {
  const active = employers.filter((employer) => employer.is_active);
  const [employees, setEmployees] = useState<AttendanceEmployee[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [employerId, setEmployerId] = useState('');
  const [startDate, setStartDate] = useState(suggestedEmployerStart);
  const [branchId, setBranchId] = useState('');
  const [search, setSearch] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    loadActive()
      .then((data) => {
        if (!mounted) return;
        setEmployees(data);
        setLoadError('');
      })
      .catch((err) => mounted && setLoadError(getApiErrorMessage(err, 'No se pudo cargar la lista.')));
    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  const visible = useMemo(
    () =>
      (employees ?? []).filter(
        (employee) =>
          (!onlyMissing || !employee.employer) &&
          (!branchId || String(employee.branch_id) === branchId) &&
          matchesSearch(search, employee.full_name, employee.employee_code),
      ),
    [employees, onlyMissing, branchId, search],
  );
  const allSelected = visible.length > 0 && visible.every((employee) => selected.has(employee.id));

  const toggle = (ids: number[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  const submit = async () => {
    if (!employerId) return setError('Elige el patrón.');
    if (!startDate) return setError('Indica desde qué fecha.');
    setError('');
    setSaving(true);
    try {
      const result = await assignEmployer({ employer_id: Number(employerId), start_date: startDate, employee_ids: [...selected] });
      notifySuccess(`Patrón asignado a ${result.assigned}.${result.unchanged ? ` Ya lo tenían: ${result.unchanged}.` : ''}`);
      onDone();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo asignar el patrón.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="assign-employer">Patrón</label>
          <select id="assign-employer" className={fieldClass} value={employerId} onChange={(event) => setEmployerId(event.target.value)}>
            <option value="">Elegir…</option>
            {active.map((employer) => <option key={employer.id} value={employer.id}>{employer.legal_name}</option>)}
          </select>
          {active.length === 0 ? <p className="mt-1 text-xs text-amber-700">Primero crea los patrones en Parámetros.</p> : null}
        </div>
        <div>
          <label className={labelClass} htmlFor="assign-start">Desde</label>
          <DateField id="assign-start" required inputClassName={fieldClass} value={startDate} onChange={setStartDate} />
        </div>
        <div>
          <label className={labelClass} htmlFor="assign-search">Buscar</label>
          <input id="assign-search" type="search" className={fieldClass} placeholder="Nombre o código" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="assign-branch">Sucursal</label>
          <select id="assign-branch" className={fieldClass} value={branchId} onChange={(event) => setBranchId(event.target.value)}>
            <option value="">Todas</option>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Toggle checked={onlyMissing} onChange={setOnlyMissing} label="Solo sin patrón" />
        {visible.length > 0 ? <Toggle checked={allSelected} onChange={(on) => toggle(visible.map((employee) => employee.id), on)} label={`Elegir los ${visible.length}`} /> : null}
      </div>

      {loadError ? (
        <div className="space-y-2 text-sm">
          <p className="text-red-800">{loadError}</p>
          <button type="button" className={secondaryButtonClass} onClick={() => setReloadKey((key) => key + 1)}>Reintentar</button>
        </div>
      ) : !employees ? (
        <p className="flex items-center gap-2 py-6 text-sm text-[var(--unilabor-neutral)]"><Loader2 size={16} className="animate-spin" /> Cargando…</p>
      ) : visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--unilabor-neutral)]">Nadie con estos filtros.</p>
      ) : (
        <ul className="max-h-[45vh] divide-y divide-[rgba(15,23,42,0.08)] overflow-y-auto rounded-xl border border-[rgba(15,23,42,0.1)]">
          {visible.map((employee) => (
            <li key={employee.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2">
                <Toggle ariaLabel={`Elegir a ${employee.full_name}`} checked={selected.has(employee.id)} onChange={(on) => toggle([employee.id], on)} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-[var(--unilabor-ink)]" title={employee.full_name}>{employee.full_name}</span>
                  <span className="block truncate text-xs text-[var(--unilabor-neutral)]">
                    {employee.branch_name ?? 'Sin sucursal'}
                    {employee.employer ? ` · ${employee.employer.legal_name} desde ${formatDate(employee.employer.start_date)}` : ''}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-[var(--unilabor-neutral)]">{selected.size} elegido(s)</span>
        <div className="flex gap-2">
          <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="button" className={primaryButtonClass} onClick={() => void submit()} disabled={saving || selected.size === 0}>
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Building2 size={15} aria-hidden="true" />} Asignar
          </button>
        </div>
      </div>
    </div>
  );
};

export const AssignEmployerDrawer = ({ open, ...form }: Props) => {
  const [saving, setSaving] = useState(false);
  return (
    <DrawerShell open={open} title="Asignar patrón" onClose={form.onClose} busy={saving} widthClass="max-w-2xl">
      <AssignForm {...form} saving={saving} setSaving={setSaving} />
    </DrawerShell>
  );
};
