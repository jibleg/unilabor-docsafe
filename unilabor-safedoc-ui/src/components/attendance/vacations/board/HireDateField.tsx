import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { patchAttendanceEmployee } from '../../../../api/service.api-attendance-employees';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { iconButtonClass, inputClass } from '../../employees/ui';
import { fmtDate } from '../vacationFormat';
import { DateField } from '../../../DateField';

interface HireDateFieldProps {
  employeeId: number;
  employeeName: string;
  hireDate: string | null;
  editable: boolean;
  onSaved: () => void;
}

/** Fecha de ingreso del colaborador (ficha de vacaciones): al corregirla se recalcula su antigüedad y su cupo. */
export const HireDateField = ({ employeeId, employeeName, hireDate, editable, onSaved }: HireDateFieldProps) => {
  const [value, setValue] = useState(hireDate ?? '');
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(hireDate ?? ''), [hireDate]);
  if (!editable) return <span>{hireDate ? fmtDate(hireDate) : <span className="text-amber-700">Sin fecha</span>}</span>;
  const save = async () => {
    setSaving(true);
    try {
      await patchAttendanceEmployee(employeeId, { hire_date: value || null });
      notifySuccess(`Fecha de ingreso de ${employeeName} guardada.`);
      onSaved();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo guardar la fecha.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex items-center gap-1">
      <DateField inputClassName={`${inputClass} h-9 max-w-[9rem] ${hireDate ? '' : 'border-amber-400'}`} value={value} onChange={(value) => setValue(value)} aria-label="Fecha de ingreso" />
      {value !== (hireDate ?? '') ? (
        <button type="button" className={iconButtonClass.replace('h-8 w-8', 'h-9 w-9')} title="Guardar fecha de ingreso" disabled={saving} onClick={() => void save()}>
          {saving ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
        </button>
      ) : null}
    </div>
  );
};
