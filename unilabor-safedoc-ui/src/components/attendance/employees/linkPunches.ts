import type { AttendanceEmployee } from '../../../api/service.api-attendance-employees';
import { linkEmployeePunches } from '../../../api/service.api-attendance-employers';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { confirmAction } from '../../../utils/confirm';
import { notifyError, notifySuccess, notifyWarning } from '../../../utils/notify';

/** Pregunta y vincula las checadas que llegaron antes de asignar el número. Devuelve true si se vincularon. */
export const offerPunchLink = async (employee: AttendanceEmployee): Promise<boolean> => {
  const count = employee.unlinked_punches;
  if (!count) return false;
  const what = count === 1 ? '1 checada anterior' : `${count} checadas anteriores`;
  const ok = await confirmAction(
    'Vincular checadas anteriores',
    `El número ${employee.device_employee_number} tiene ${what} sin dueño. Confirma que son de ${employee.full_name}: después no se podrán pasar a otra persona.`,
    'Vincular',
    'primary',
  );
  if (!ok) return false;
  try {
    const result = await linkEmployeePunches(employee.id);
    if (result.recalculated) notifySuccess(`Checadas vinculadas: ${result.linked}.`);
    else notifyWarning(`Checadas vinculadas: ${result.linked}. Falta recalcular sus días desde Días.`);
    return true;
  } catch (err) {
    notifyError(getApiErrorMessage(err, 'No se pudieron vincular las checadas.'));
    return false;
  }
};
