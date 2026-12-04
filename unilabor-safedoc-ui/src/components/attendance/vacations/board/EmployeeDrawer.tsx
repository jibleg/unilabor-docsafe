import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, CalendarPlus, FileBadge, FilePen, Loader2, ShieldCheck, ShieldOff } from 'lucide-react';
import { getEmployeeFile, grantPrivilege, listPositionKeys, revokePrivilege, VACATION_PATHS } from '../../../../api/service.api-vacations';
import { downloadAttendanceFile, openAttendanceFile } from '../../../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { EmployeeVacationFile, Semester } from '../../../../types/vacations';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { DrawerShell } from '../../schedule/DrawerShell';
import { iconButtonClass, inputClass, labelClass } from '../../employees/ui';
import { ReasonModal } from '../ReasonModal';
import { RequestsTable } from '../RequestsTable';
import { KIND_LABELS, fmtDate } from '../vacationFormat';
import type { SearchableOption } from '../../../SearchableSelect';
import { ActionDrawer, type ActionMode } from './ActionDrawer';
import { AllotmentsSection } from './AllotmentsSection';
import { CollectiveDaysSection } from './CollectiveDaysSection';
import { HireDateField } from './HireDateField';
import { PrimaryPositionField } from './PrimaryPositionField';

interface EmployeeDrawerProps {
  employeeId: number | null;
  semesters: Semester[];
  semesterId: number;
  today: string;
  canManage: boolean;
  /** Puede corregir la fecha de ingreso (permiso de horarios). */
  canEditHireDate: boolean;
  onClose: () => void;
  onChanged: () => void;
  onOpenRequest: (requestId: number) => void;
}

type Modal = { type: 'privilege' } | { type: 'revoke' } | null;

const NOTICE_LABELS: Record<string, string> = {
  window_opened: 'Ventana abierta',
  window_reminder: 'Recordatorio',
  request_received: 'Solicitud recibida',
  request_resolved: 'Resolución',
  change_resolved: 'Resolución de cambio',
  authority_move: 'Movimiento por autoridad',
  direct_assignment: 'Asignación directa',
  collective_applied: 'Días colectivos',
  calendar_published: 'Calendarización publicada',
};

/** Ficha de vacaciones del colaborador: derecho, cupos, solicitudes, dias, avisos y acciones de RH. */
export const EmployeeDrawer = ({ employeeId, semesters, semesterId, today, canManage, canEditHireDate, onClose, onChanged, onOpenRequest }: EmployeeDrawerProps) => {
  const [file, setFile] = useState<EmployeeVacationFile | null>(null);
  const [action, setAction] = useState<ActionMode | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [validUntil, setValidUntil] = useState('');
  const [positions, setPositions] = useState<SearchableOption[]>([]);

  useEffect(() => {
    if (!employeeId) return;
    void listPositionKeys()
      .then((list) => setPositions(list.map((item) => ({ value: String(item.id), label: item.label }))))
      .catch(() => setPositions([]));
  }, [employeeId]);

  const load = useCallback(() => {
    if (!employeeId) return;
    void getEmployeeFile(employeeId)
      .then(setFile)
      .catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo cargar la ficha.')));
  }, [employeeId]);

  useEffect(load, [load]);
  // Mientras llega la ficha de otra persona no se muestra la anterior.
  const shown = file && file.profile.id === employeeId ? file : null;

  const changed = () => {
    load();
    onChanged();
  };
  // Constancia del año de vacaciones vigente (desde el arranque; hoy 2027).
  const year = shown?.current_year ?? Number(today.slice(0, 4));

  return (
    <DrawerShell open={employeeId !== null} title={shown?.profile.full_name ?? 'Colaborador'} subtitle={shown ? [shown.profile.position, shown.profile.branch_name].filter(Boolean).join(' · ') : undefined} onClose={onClose} widthClass="max-w-3xl">
      {!shown ? (
        <Loader2 size={18} className="animate-spin" aria-hidden="true" />
      ) : (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            {canManage ? (
              <>
                <button type="button" className={iconButtonClass} title="Mover vacaciones por autoridad" onClick={() => setAction('authority_move')}>
                  <ArrowRightLeft size={15} aria-hidden="true" />
                </button>
                <button type="button" className={iconButtonClass} title="Asignación directa (no solicitó en la ventana)" onClick={() => setAction('direct_assignment')}>
                  <CalendarPlus size={15} aria-hidden="true" />
                </button>
                <button type="button" className={iconButtonClass} title="Capturar solicitud entregada en papel" onClick={() => setAction('on_behalf')}>
                  <FilePen size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`${iconButtonClass} ${shown.privileged ? 'bg-violet-100 text-violet-800' : ''}`}
                  title={shown.privileged ? `Con privilegio de anticipación corta (${shown.privilege?.reason ?? ''}). Clic para retirarlo.` : 'Sin privilegio. Clic para otorgarlo.'}
                  onClick={() => setModal({ type: shown.privileged ? 'revoke' : 'privilege' })}
                >
                  {shown.privileged ? <ShieldCheck size={15} aria-hidden="true" /> : <ShieldOff size={15} aria-hidden="true" />}
                </button>
              </>
            ) : null}
            <button
              type="button"
              className={iconButtonClass}
              title={`Constancia anual de vacaciones ${year} (art. 81)`}
              onClick={() => void downloadAttendanceFile(VACATION_PATHS.certificate(shown.profile.id), { year }, `Constancia-${year}.pdf`).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo generar la constancia.')))}
            >
              <FileBadge size={15} aria-hidden="true" />
            </button>
            <span className="text-xs text-[var(--unilabor-neutral)]">
              Saldo {shown.current_year}{' '}
              <b>{shown.years.find((item) => item.year === shown.current_year)?.available_days ?? 0}</b> día(s)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--color-brand-700)]">Puesto principal</span>
            <PrimaryPositionField
              employeeId={shown.profile.id}
              employeeName={shown.profile.full_name}
              positionId={shown.profile.primary_position_id}
              positionLabel={shown.profile.position}
              options={positions}
              editable={canManage}
              onSaved={changed}
            />
            <span className="ml-2 font-semibold text-[var(--color-brand-700)]">Ingreso</span>
            <HireDateField
              employeeId={shown.profile.id}
              employeeName={shown.profile.full_name}
              hireDate={shown.profile.hire_date}
              editable={canEditHireDate}
              onSaved={changed}
            />
            <span className="w-full text-[11px] text-[var(--unilabor-neutral)]">Nadie más con este puesto puede estar de vacaciones a la vez, en ninguna sucursal.</span>
          </div>

          <AllotmentsSection
            employeeId={shown.profile.id}
            allotments={shown.allotments}
            transfers={shown.transfers}
            collective={shown.collective}
            today={today}
            canManage={canManage}
            onChanged={changed}
          />

          <CollectiveDaysSection collective={shown.collective} years={shown.years} />

          <section>
            <h3 className="mb-1 text-xs font-bold uppercase text-[var(--color-brand-700)]">Solicitudes y cambios</h3>
            <RequestsTable
              items={shown.requests}
              compact
              onOpen={(item) => onOpenRequest(item.id)}
              onPdf={(item) => void openAttendanceFile(VACATION_PATHS.requestPdf(item.id)).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo abrir el PDF.')))}
            />
          </section>

          <section>
            <h3 className="mb-1 text-xs font-bold uppercase text-[var(--color-brand-700)]">Días registrados</h3>
            <ul className="max-h-48 space-y-0.5 overflow-y-auto text-xs">
              {shown.incidents.map((item) => (
                <li key={item.id} className={item.status === 'cancelled' ? 'text-[var(--unilabor-neutral)] line-through' : ''}>
                  {item.start_date === item.end_date ? fmtDate(item.start_date) : `${fmtDate(item.start_date)} al ${fmtDate(item.end_date)}`} · {item.days ?? 0} día(s) ·{' '}
                  {item.type === 'company_rest' ? 'Descanso concedido' : KIND_LABELS[(item.kind ?? 'request') as keyof typeof KIND_LABELS] ?? 'Vacaciones'}
                  {item.folio ? ` · ${item.folio}` : ''}
                </li>
              ))}
              {shown.incidents.length === 0 ? <li className="text-[var(--unilabor-neutral)]">Sin vacaciones registradas.</li> : null}
            </ul>
          </section>

          <section>
            <h3 className="mb-1 text-xs font-bold uppercase text-[var(--color-brand-700)]">Avisos enviados</h3>
            <ul className="max-h-40 space-y-0.5 overflow-y-auto text-xs">
              {shown.notices.map((notice) => (
                <li key={notice.id}>
                  <span className="font-semibold">{NOTICE_LABELS[notice.kind] ?? notice.kind}</span> · {new Date(notice.created_at).toLocaleString('es-MX')} ·{' '}
                  {notice.delivered_at ? `entregado ${new Date(notice.delivered_at).toLocaleString('es-MX')}` : 'sin entregar'}
                  {notice.email_sent_at ? ' · correo enviado' : ''}
                </li>
              ))}
              {shown.notices.length === 0 ? <li className="text-[var(--unilabor-neutral)]">Sin avisos.</li> : null}
            </ul>
            <p className="mt-1 text-[10px] text-[var(--unilabor-neutral)]">En una asignación directa, «entregado» es la aceptación del colaborador.</p>
          </section>
        </div>
      )}

      {shown ? (
        <ActionDrawer
          mode={action}
          employee={{ id: shown.profile.id, full_name: shown.profile.full_name }}
          semesters={semesters}
          initialSemesterId={semesterId}
          incidents={shown.incidents}
          today={today}
          onClose={() => setAction(null)}
          onDone={changed}
        />
      ) : null}

      {shown && modal?.type === 'privilege' ? (
        <ReasonModal
          title="Otorgar privilegio"
          description="Podrá solicitar fuera de la ventana (extemporánea) con 1 día de anticipación y agregar, quitar o mover días aprobados, siempre con autorización de RH."
          confirmLabel="Otorgar"
          onClose={() => setModal(null)}
          onConfirm={async (reason) => {
            try {
              await grantPrivilege({ employee_id: shown.profile.id, reason, valid_until: validUntil || undefined });
              notifySuccess('Privilegio otorgado.');
              changed();
              return null;
            } catch (err) {
              return getApiErrorMessage(err, 'No se pudo otorgar.');
            }
          }}
        >
          <div>
            <label className={labelClass} htmlFor="privilege-until">Vigente hasta (opcional)</label>
            <input id="privilege-until" type="date" className={inputClass} value={validUntil} onChange={(event) => setValidUntil(event.target.value)} />
          </div>
        </ReasonModal>
      ) : null}
      {shown?.privilege && modal?.type === 'revoke' ? (
        <ReasonModal
          title="Retirar privilegio"
          confirmLabel="Retirar"
          onClose={() => setModal(null)}
          onConfirm={async (reason) => {
            try {
              await revokePrivilege(shown.privilege!.id, reason);
              notifySuccess('Privilegio retirado.');
              changed();
              return null;
            } catch (err) {
              return getApiErrorMessage(err, 'No se pudo retirar.');
            }
          }}
        />
      ) : null}
    </DrawerShell>
  );
};
