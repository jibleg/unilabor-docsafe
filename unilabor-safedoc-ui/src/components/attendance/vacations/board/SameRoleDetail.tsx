import type { VacationRequestDetail } from '../../../../types/vacations';
import { fmtDate, seniorityText } from '../vacationFormat';

/** Hoy en la fecha local del navegador ('YYYY-MM-DD'), para los años de antigüedad. */
const localToday = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/**
 * Quien mas del mismo puesto principal tiene ese dia: nombre, estado, ingreso y
 * antiguedad. Las solicitudes vienen en `competitors`; quien no aparece ahi
 * tiene el dia como vacaciones ya autorizadas. Es el contenido de un HoverTip.
 */
export const SameRoleDetail = ({ names, date, detail, today = localToday() }: { names: string[]; date: string; detail: VacationRequestDetail; today?: string }) => (
  <span className="block space-y-1.5">
    <span className="block text-[10px] font-semibold uppercase text-slate-300">Mismo puesto principal · {fmtDate(date)}</span>
    {names.map((name) => {
      const match = detail.competitors.find((row) => !row.is_current && row.employee_name === name && row.overlap_days.includes(date));
      const pending = match?.status === 'submitted';
      return (
        <span key={name} className="block">
          <span className="block font-semibold">{name}</span>
          <span className={`block ${pending ? 'text-amber-300' : 'text-emerald-300'}`}>
            {pending ? 'Pendiente de autorizar' : 'Vacaciones autorizadas'}
            {match?.folio ? ` · ${match.folio}` : ''}
          </span>
          {match ? (
            <span className="block font-normal text-slate-300">
              Ingreso {fmtDate(match.hire_date)} · {seniorityText(match.hire_date, today)}
              {match.hire_date ? ' de antigüedad' : ''}
            </span>
          ) : null}
        </span>
      );
    })}
  </span>
);
