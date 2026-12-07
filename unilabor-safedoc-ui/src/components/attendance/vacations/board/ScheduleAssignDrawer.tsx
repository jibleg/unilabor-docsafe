import { useEffect, useRef, useState } from 'react';
import { getScheduleWeek, type AttendanceShift } from '../../../../api/service.api-attendance-schedule';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { notifyError } from '../../../../utils/notify';
import { AssignModal } from '../../schedule/AssignModal';
import { orderedWeekdays } from '../../schedule/scheduleHelpers';

interface ScheduleAssignDrawerProps {
  employee: { id: number; name: string };
  today: string;
  onClose: () => void;
  onSaved: () => void;
}

interface ScheduleBasis {
  shifts: AttendanceShift[];
  maxShiftsPerDay: number;
  weekdayOrder: number[];
}

/**
 * Configurar el turno de un colaborador «sin turno» desde Vacaciones: el mismo
 * formulario de Horarios (Programar turno) en un drawer, repitiendo cada semana
 * desde hoy. Sin turno se usa el supuesto de Parámetros (lunes a sábado por omisión).
 */
export const ScheduleAssignDrawer = ({ employee, today, onClose, onSaved }: ScheduleAssignDrawerProps) => {
  const [basis, setBasis] = useState<ScheduleBasis | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    // Una fila basta: de la semana solo se usan los turnos y los parametros.
    void getScheduleWeek({ limit: 1 })
      .then((week) =>
        setBasis({
          shifts: week.shifts.filter((shift) => shift.is_active),
          maxShiftsPerDay: week.max_shifts_per_day,
          weekdayOrder: orderedWeekdays(week.week_start_date),
        }),
      )
      .catch((err) => {
        notifyError(getApiErrorMessage(err, 'No se pudieron cargar los turnos.'));
        closeRef.current();
      });
  }, []);

  if (!basis) return null;
  return (
    <AssignModal
      asDrawer
      employees={[employee]}
      shifts={basis.shifts}
      weekdayOrder={basis.weekdayOrder}
      maxShiftsPerDay={basis.maxShiftsPerDay}
      initialDate={today}
      initialRepeat={{ repeats: true, weekInterval: 1, weekdays: [1, 2, 3, 4, 5] }}
      hasExistingOnDate={() => false}
      onClose={onClose}
      onSaved={onSaved}
      onShiftCreated={(shift) => setBasis((prev) => (prev ? { ...prev, shifts: [...prev.shifts, shift] } : prev))}
    />
  );
};
