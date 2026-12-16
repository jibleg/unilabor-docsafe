import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Save, ScanText, Sparkles, Wand2 } from 'lucide-react';
import {
  getAttendanceEmployee,
  getNextEmployeeNumber,
  patchAttendanceEmployee,
  type AttendanceEmployee,
  type EmployeeOvertimeRule,
} from '../../../api/service.api-attendance-employees';
import type { AttendanceBranch } from '../../../api/service.api-attendance-common';
import { getEmployeeCurp, listEmployers, type Employer } from '../../../api/service.api-attendance-employers';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifySuccess } from '../../../utils/notify';
import { useHasPermission } from '../../../utils/permissions';
import { todayIso } from '../shared/format';
import { CurpReaderModal } from './CurpReaderModal';
import { OVERTIME_RULES } from './overtimeRule';
import { suggestedEmployerStart } from './employerStart';
import { offerPunchLink } from './linkPunches';
import { DEVICE_NUMBER_HELP, isValidDeviceNumber, onlyDeviceDigits } from './readiness';
import { Toggle } from '../shared/Toggle';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from './ui';
import { DateField } from '../../DateField';

interface Props {
  employee: AttendanceEmployee;
  branches: AttendanceBranch[];
  onSaved: (employee: AttendanceEmployee) => void;
  onCancel: () => void;
}

/** Formulario de datos de asistencia (habilitado, numero de empleado, sucursal, ingreso, patron y CURP). */
export const AttendanceDataForm = ({ employee, branches, onSaved, onCancel }: Props) => {
  const [isEnabled, setIsEnabled] = useState(employee.is_enabled);
  const [deviceNumber, setDeviceNumber] = useState(employee.device_employee_number ?? '');
  const [branchId, setBranchId] = useState(employee.branch_id !== null ? String(employee.branch_id) : '');
  const [hireDate, setHireDate] = useState(employee.hire_date ?? '');
  const [extraIds, setExtraIds] = useState<number[]>(() => employee.device_branches.filter((b) => b.is_extra).map((b) => b.branch_id));
  const canIdentity = useHasPermission('ATTENDANCE.IDENTITY.MANAGE');
  const [employers, setEmployers] = useState<Employer[]>([]);
  const [employerId, setEmployerId] = useState(employee.employer ? String(employee.employer.id) : '');
  const [employerStart, setEmployerStart] = useState(employee.employer?.start_date ?? suggestedEmployerStart());
  // undefined = aún no se carga: el campo queda deshabilitado y no se envía.
  const [storedCurp, setStoredCurp] = useState<string | undefined>(undefined);
  const [curp, setCurp] = useState('');
  const [readingCurp, setReadingCurp] = useState(false);
  const [overtimeRule, setOvertimeRule] = useState<EmployeeOvertimeRule>(employee.overtime_rule?.rule ?? 'global');
  const [overtimeStart, setOvertimeStart] = useState(todayIso());
  const overtimeChanged = overtimeRule !== (employee.overtime_rule?.rule ?? 'global');
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    listEmployers()
      .then((list) => mounted && setEmployers(list))
      .catch(() => mounted && setError('No se pudieron cargar los patrones.'));
    if (canIdentity) {
      getEmployeeCurp(employee.id)
        .then((value) => {
          if (!mounted) return;
          setStoredCurp(value ?? '');
          setCurp(value ?? '');
        })
        .catch(() => mounted && setError('No se pudo cargar la CURP.'));
    }
    return () => {
      mounted = false;
    };
  }, [employee.id, canIdentity]);

  const sameEmployer = employee.employer !== null && String(employee.employer?.id) === employerId;
  const employerOptions = employers.filter((item) => item.is_active || item.id === employee.employer?.id);

  const chooseEmployer = (value: string) => {
    setEmployerId(value);
    setEmployerStart(employee.employer && String(employee.employer.id) === value ? employee.employer.start_date : suggestedEmployerStart());
  };

  const numberInvalid = deviceNumber.trim() !== '' && !isValidDeviceNumber(deviceNumber);

  const handleGenerate = async () => {
    setGenerating(true);
    setError('');
    try {
      setDeviceNumber(await getNextEmployeeNumber(employee.id, branchId));
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo generar el número de empleado.'));
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (numberInvalid) return setError(`Número de empleado no válido. ${DEVICE_NUMBER_HELP}`);
    if (isEnabled && (!branchId || !deviceNumber.trim())) {
      return setError('Para habilitar necesitas sucursal y número de empleado.');
    }
    if (storedCurp !== undefined && curp && curp.length !== 18) return setError('La CURP lleva 18 caracteres.');
    const employerChanged = employerId !== '' && (!sameEmployer || employerStart !== employee.employer?.start_date);
    if (employerChanged && sameEmployer && employee.employer && employerStart > employee.employer.start_date) {
      return setError('Ya tiene ese patrón desde antes: la fecha solo se puede adelantar.');
    }
    setSaving(true);
    setError('');
    try {
      const saved = await patchAttendanceEmployee(employee.id, {
        is_enabled: isEnabled,
        device_employee_number: deviceNumber.trim() || null,
        branch_id: branchId ? Number(branchId) : null,
        hire_date: hireDate || null,
        extra_branch_ids: extraIds.filter((id) => String(id) !== branchId),
        ...(employerChanged ? { employer: { employer_id: Number(employerId), start_date: employerStart } } : {}),
        ...(overtimeChanged ? { overtime_rule: { rule: overtimeRule, start_date: overtimeStart } } : {}),
        ...(storedCurp !== undefined && curp !== storedCurp ? { curp: curp || null } : {}),
      });
      notifySuccess('Datos de asistencia guardados.');
      const linked = await offerPunchLink(saved);
      onSaved(linked ? await getAttendanceEmployee(saved.id).catch(() => saved) : saved);
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudieron guardar los datos.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 text-sm font-semibold text-[var(--unilabor-ink)]">
        <Toggle checked={isEnabled} onChange={setIsEnabled} />
        Habilitado para checar
      </label>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor={`ad-branch-${employee.id}`}>Sucursal</label>
          <select id={`ad-branch-${employee.id}`} className={inputClass} value={branchId} disabled={generating} onChange={(event) => setBranchId(event.target.value)}>
            <option value="">Sin sucursal</option>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor={`ad-hire-${employee.id}`}>Fecha de ingreso</label>
          <DateField id={`ad-hire-${employee.id}`} inputClassName={inputClass} value={hireDate} onChange={(value) => setHireDate(value)} />
        </div>
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor={`ad-num-${employee.id}`}>Número de empleado</label>
          <div className="flex gap-2">
            <input
              id={`ad-num-${employee.id}`}
              className={`${inputClass} ${numberInvalid ? 'border-red-400' : ''}`}
              maxLength={20}
              inputMode="numeric"
              pattern="[0-9]*"
              aria-invalid={numberInvalid}
              value={deviceNumber}
              disabled={employee.number_locked || generating}
              onChange={(event) => setDeviceNumber(onlyDeviceDigits(event.target.value))}
            />
            {!employee.number_locked ? (
              <button
                type="button"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] disabled:cursor-not-allowed disabled:opacity-40"
                title={branchId ? 'Siguiente número de la sucursal' : 'Elige primero la sucursal'}
                aria-label="Generar número de empleado"
                disabled={!branchId || generating || saving}
                onClick={() => void handleGenerate()}
              >
                {generating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} aria-hidden="true" />} Generar
              </button>
            ) : null}
            {!employee.number_locked && employee.suggested_device_number && deviceNumber !== employee.suggested_device_number ? (
              <button type="button" className={secondaryButtonClass} onClick={() => setDeviceNumber(employee.suggested_device_number ?? '')}>
                <Wand2 size={15} aria-hidden="true" /> Usar {employee.suggested_device_number}
              </button>
            ) : null}
          </div>
          <p className={`mt-1 text-xs ${numberInvalid ? 'text-red-700' : 'text-[var(--unilabor-neutral)]'}`}>
            {employee.number_locked
              ? 'Ya tiene checadas registradas: el número de empleado no se puede cambiar.'
              : `${DEVICE_NUMBER_HELP} No se repite entre colaboradores.`}
          </p>
        </div>
        <div>
          <label className={labelClass} htmlFor={`ad-employer-${employee.id}`}>Patrón</label>
          <select id={`ad-employer-${employee.id}`} className={inputClass} value={employerId} onChange={(event) => chooseEmployer(event.target.value)}>
            {!employee.employer ? <option value="">Sin patrón</option> : null}
            {employerOptions.length === 0 && employee.employer ? <option value={employee.employer.id}>{employee.employer.legal_name}</option> : null}
            {employerOptions.map((item) => <option key={item.id} value={item.id}>{item.legal_name}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor={`ad-employer-start-${employee.id}`}>Patrón desde</label>
          <DateField id={`ad-employer-start-${employee.id}`} required disabled={!employerId} inputClassName={inputClass} value={employerStart} onChange={setEmployerStart} />
        </div>
        <div>
          <label className={labelClass} htmlFor={`ad-overtime-${employee.id}`}>Horas extra</label>
          <select id={`ad-overtime-${employee.id}`} className={inputClass} value={overtimeRule} onChange={(event) => setOvertimeRule(event.target.value as EmployeeOvertimeRule)}>
            {OVERTIME_RULES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor={`ad-overtime-start-${employee.id}`}>Regla desde</label>
          <DateField id={`ad-overtime-start-${employee.id}`} required disabled={!overtimeChanged} min={todayIso()} inputClassName={inputClass} value={overtimeChanged ? overtimeStart : employee.overtime_rule?.start_date ?? ''} onChange={setOvertimeStart} />
        </div>
        {canIdentity ? (
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor={`ad-curp-${employee.id}`}>CURP</label>
            <div className="flex gap-2">
              <input
                id={`ad-curp-${employee.id}`}
                className={`${inputClass} font-mono`}
                maxLength={18}
                autoComplete="off"
                value={curp}
                disabled={storedCurp === undefined}
                onChange={(event) => setCurp(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              />
              <button
                type="button"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] disabled:cursor-not-allowed disabled:opacity-40"
                title="Desde el expediente o un PDF"
                aria-label="Obtener la CURP"
                disabled={storedCurp === undefined || saving}
                onClick={() => setReadingCurp(true)}
              >
                <ScanText size={14} aria-hidden="true" /> Obtener
              </button>
            </div>
            {readingCurp ? <CurpReaderModal employeeId={employee.id} fullName={employee.full_name} onUse={setCurp} onClose={() => setReadingCurp(false)} /> : null}
          </div>
        ) : null}
      </div>
      <fieldset>
        <legend className={labelClass}>Registrar también en estos relojes</legend>
        <p className="mb-2 text-xs text-[var(--unilabor-neutral)]">
          Para quien checa en varias sucursales (ej. choferes). Su turno y el tablero siguen contando bajo la sucursal base.
        </p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {branches.filter((branch) => String(branch.id) !== branchId).map((branch) => (
            <label key={branch.id} className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[rgba(15,23,42,0.12)] px-3 py-1.5 text-sm">
              <span className="min-w-0 truncate">{branch.name}</span>
              <Toggle
                ariaLabel={branch.name}
                checked={extraIds.includes(branch.id)}
                onChange={(next) =>
                  setExtraIds((current) => (next ? [...current, branch.id] : current.filter((id) => id !== branch.id)))}
              />
            </label>
          ))}
        </div>
        {branches.filter((branch) => String(branch.id) !== branchId).length > 1 && (
          <div className="mt-1.5 flex gap-3 text-xs font-semibold">
            <button type="button" className="text-[var(--color-brand-700)] hover:underline" onClick={() => setExtraIds(branches.filter((b) => String(b.id) !== branchId).map((b) => b.id))}>
              Todas
            </button>
            <button type="button" className="text-[var(--color-brand-700)] hover:underline" onClick={() => setExtraIds([])}>Ninguna</button>
          </div>
        )}
      </fieldset>
      {error ? (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onCancel} disabled={saving}>Cancelar</button>
        <button type="button" className={primaryButtonClass} onClick={() => void handleSave()} disabled={saving || generating}>
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} aria-hidden="true" />} Guardar
        </button>
      </div>
    </div>
  );
};
