import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCheck, FileText, Loader2, Save, X } from 'lucide-react';
import { getRequest, resolveRequest, VACATION_PATHS } from '../../../../api/service.api-vacations';
import { openAttendanceFile } from '../../../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { VacationRequestDetail } from '../../../../types/vacations';
import { notifyError, notifySuccess, notifyWarning } from '../../../../utils/notify';
import { HoverTip } from '../../../HoverTip';
import { DrawerShell } from '../../schedule/DrawerShell';
import { SameRoleDetail } from './SameRoleDetail';
import { Toggle } from '../../shared/Toggle';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../../employees/ui';
import { STATUS_LABELS, TIER_LABELS, fmtDate, sameRoleText, statusClass, statusLabel } from '../vacationFormat';

interface ResolveDrawerProps {
  requestId: number | null;
  canManage: boolean;
  onClose: () => void;
  onResolved: () => void;
}

const keyOf = (operation: string, date: string) => `${operation}:${date}`;

const DECISION_CHIPS = {
  approved: { label: 'Autorizado', className: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Rechazado', className: 'bg-rose-100 text-rose-800' },
} as const;

/**
 * Detalle de una solicitud: cupo, avisos, orden por antiguedad y decision de RH
 * dia por dia. Los dias ya resueltos en una ronda anterior quedan fijos; aqui
 * se resuelven todos los que siguen pendientes.
 */
export const ResolveDrawer = ({ requestId, canManage, onClose, onResolved }: ResolveDrawerProps) => {
  const [detail, setDetail] = useState<VacationRequestDetail | null>(null);
  const [decisions, setDecisions] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState('');
  const [advance, setAdvance] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!requestId) return;
    setDetail(null);
    setError('');
    setNotes('');
    setAdvance(false);
    void getRequest(requestId)
      .then((data) => {
        setDetail(data);
        setDecisions(Object.fromEntries(data.days.map((day) => [keyOf(day.operation, day.date), day.decision !== 'rejected'])));
      })
      .catch((err) => setError(getApiErrorMessage(err, 'No se pudo abrir la solicitud.')));
  }, [requestId]);

  const editable = canManage && detail?.status === 'submitted';
  const openDays = useMemo(() => (detail?.days ?? []).filter((day) => day.decision === 'pending'), [detail]);
  const allApproved = openDays.every((day) => decisions[keyOf(day.operation, day.date)]);
  const partlyResolved = detail?.status === 'submitted' && openDays.length < (detail?.days.length ?? 0);

  const save = async (all: boolean | null) => {
    if (!detail) return;
    const final = all === null ? decisions : Object.fromEntries(openDays.map((day) => [keyOf(day.operation, day.date), all]));
    setSaving(true);
    setError('');
    try {
      const result = await resolveRequest(detail.id, {
        decisions: openDays.map((day) => ({ date: day.date, operation: day.operation, approve: Boolean(final[keyOf(day.operation, day.date)]) })),
        notes: notes.trim() || undefined,
        advance,
      });
      notifySuccess(result.status === 'approved' ? 'Solicitud aprobada.' : result.status === 'rejected' ? 'Solicitud no aprobada.' : 'Solicitud aprobada de forma parcial.');
      result.warnings.forEach((warning) => notifyWarning(warning));
      onResolved();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo resolver la solicitud.'));
    } finally {
      setSaving(false);
    }
  };

  const footer = editable ? (
    <>
      <button type="button" className={secondaryButtonClass} disabled={saving} onClick={() => void save(false)} title="No aprobar ningún día pendiente (escribe el motivo)">
        <X size={15} aria-hidden="true" /> No aprobar
      </button>
      <button type="button" className={secondaryButtonClass} disabled={saving} onClick={() => void save(null)} title="Guardar la decisión día por día">
        <Save size={15} aria-hidden="true" /> Guardar decisión
      </button>
      <button type="button" className={primaryButtonClass} disabled={saving} onClick={() => void save(true)} title="Aprobar todos los días pendientes">
        {saving ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <CheckCheck size={15} aria-hidden="true" />} Aprobar todo
      </button>
    </>
  ) : null;

  return (
    <DrawerShell open={requestId !== null} title={detail?.folio ?? 'Solicitud'} subtitle={detail ? `${detail.kind_label} · ${detail.employee.full_name}` : undefined} onClose={onClose} busy={saving} widthClass="max-w-2xl" footer={footer}>
      <div className="space-y-4 text-sm">
        {!detail && !error ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}
        {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p> : null}
        {detail ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusClass({ status: detail.status, partially_resolved: partlyResolved })}`}>
                {statusLabel({ status: detail.status, partially_resolved: partlyResolved })}
              </span>
              <span className="text-xs text-[var(--unilabor-neutral)]">
                Recibida {new Date(detail.submitted_at).toLocaleString('es-MX')} {detail.captured_on_behalf ? `· capturada por ${detail.submitted_by_name ?? 'RH'}` : ''}
              </span>
              {detail.folio ? (
                <button type="button" className={secondaryButtonClass} onClick={() => void openAttendanceFile(VACATION_PATHS.requestPdf(detail.id)).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo abrir el PDF.')))}>
                  <FileText size={15} aria-hidden="true" /> REH-REG-016
                </button>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <p><span className="block text-[10px] uppercase text-[var(--unilabor-neutral)]">Puesto</span>{detail.employee.position ?? '—'}</p>
              <p><span className="block text-[10px] uppercase text-[var(--unilabor-neutral)]">Sucursal</span>{detail.employee.branch_name ?? '—'}</p>
              <p><span className="block text-[10px] uppercase text-[var(--unilabor-neutral)]">Ingreso</span>{fmtDate(detail.employee.hire_date)}</p>
              <p><span className="block text-[10px] uppercase text-[var(--unilabor-neutral)]">Suplente</span>{detail.substitute?.full_name ?? '—'}</p>
              {detail.allotment ? (
                <>
                  <p><span className="block text-[10px] uppercase text-[var(--unilabor-neutral)]">Cupo semestre</span>{detail.allotment.quota_days + detail.allotment.carried_in_days + detail.allotment.adjustment_days + detail.allotment.transfer_days}</p>
                  <p><span className="block text-[10px] uppercase text-[var(--unilabor-neutral)]">Usado</span>{detail.allotment.used_days}</p>
                  <p><span className="block text-[10px] uppercase text-[var(--unilabor-neutral)]">En análisis</span>{detail.allotment.pending_days}</p>
                  <p><span className="block text-[10px] uppercase text-[var(--unilabor-neutral)]">Libre</span>{detail.allotment.available_days}</p>
                </>
              ) : null}
            </div>
            {detail.reason ? <p className="rounded-lg bg-[rgba(248,250,252,0.95)] px-3 py-2 text-xs"><span className="font-semibold">Motivo del colaborador:</span> {detail.reason}</p> : null}

            {[...new Set([...(editable ? detail.current_warnings : detail.submitted_warnings)])].map((warning) => (
              <p key={warning} className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> {warning}
              </p>
            ))}

            {detail.competitors.length > 0 ? (
              <div>
                <h3 className="mb-1 text-xs font-bold uppercase text-[var(--color-brand-700)]">Mismo puesto principal (todas las sucursales): orden de preferencia</h3>
                <table className="w-full text-xs max-sm:block sm:[&_:is(td,th)]:pr-2">
                  <thead className="text-left text-[10px] max-sm:hidden uppercase text-[var(--unilabor-neutral)]">
                    <tr><th className="py-1">#</th><th>Colaborador</th><th>Ingreso</th><th>Entrega</th><th>Días que se cruzan</th><th>Estado</th></tr>
                  </thead>
                  {/* En celular cada fila se apila: seis columnas no caben sin desplazamiento horizontal. */}
                  <tbody className="max-sm:block">
                    {detail.competitors.map((row) => (
                      <tr key={row.request_id} className={`max-sm:flex max-sm:flex-wrap max-sm:gap-x-2 max-sm:px-1 max-sm:py-1 ${row.is_current ? 'bg-[color-mix(in_srgb,var(--color-brand-200)_30%,transparent)] font-semibold' : ''}`}>
                        <td className="sm:py-1">{row.rank}{row.tie ? ' =' : ''}</td>
                        <td>{row.employee_name}</td>
                        <td><span className="sm:hidden">Ingreso </span>{fmtDate(row.hire_date)}</td>
                        <td title={new Date(row.submitted_at).toLocaleString('es-MX')}>{TIER_LABELS[row.tier]} · {fmtDate(row.submitted_at)}</td>
                        <td><span className="sm:hidden">Se cruzan: </span>{row.overlap_days.map(fmtDate).join(', ')}</td>
                        <td>{STATUS_LABELS[row.status]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {detail.competitors.some((row) => row.tie) ? <p className="mt-1 text-[11px] text-amber-700">Hay empate de antigüedad (=): lo decide RH.</p> : null}
              </div>
            ) : null}

            <div>
              <h3 className="mb-1 text-xs font-bold uppercase text-[var(--color-brand-700)]">Días</h3>
              <div className="grid gap-1 sm:grid-cols-2">
                {detail.days.map((day) => {
                  const key = keyOf(day.operation, day.date);
                  const on = Boolean(decisions[key]);
                  // Resuelto en una ronda anterior de una solicitud que sigue abierta: ya no se cambia.
                  const chip = detail.status === 'submitted' && day.decision !== 'pending' ? DECISION_CHIPS[day.decision] : null;
                  return (
                    <label key={key} className="flex items-center justify-between gap-2 rounded-lg border border-[rgba(15,23,42,0.08)] px-2 py-1 text-xs">
                      <span>
                        <span className={day.operation === 'remove' ? 'text-rose-700' : ''}>{day.operation === 'remove' ? 'Quitar ' : ''}{fmtDate(day.date)}</span>
                        {!day.working ? <span className="ml-1 text-[10px] text-[var(--unilabor-neutral)]">(no laborable)</span> : null}
                        {detail.same_role[day.date]?.length ? (
                          <HoverTip className="ml-1 text-[10px] text-amber-700" content={<SameRoleDetail names={detail.same_role[day.date]!} date={day.date} detail={detail} />}>
                            {sameRoleText(detail.same_role[day.date]!.length)}
                          </HoverTip>
                        ) : null}
                      </span>
                      {chip ? (
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${chip.className}`}>{chip.label}</span>
                      ) : (
                        <Toggle
                          checked={on}
                          disabled={!editable}
                          title={on ? 'Se aprueba (clic para no aprobar)' : 'No se aprueba (clic para aprobar)'}
                          onChange={() => setDecisions((current) => ({ ...current, [key]: !on }))}
                        />
                      )}
                    </label>
                  );
                })}
              </div>
              {editable ? (
                <p className="mt-1 text-[11px] text-[var(--unilabor-neutral)]">
                  Aquí se resuelven todos los días pendientes: los apagados quedan rechazados. Para dejar días pendientes usa «Resolver» en el calendario.
                </p>
              ) : null}
            </div>

            {detail.resolved_at ? (
              <p className="rounded-lg bg-[rgba(248,250,252,0.95)] px-3 py-2 text-xs">
                {partlyResolved ? 'Última resolución:' : 'Resolvió'} {detail.resolved_by_name ?? 'RH'} el {fmtDate(detail.resolved_at)}. Días autorizados: {detail.approved_days ?? 0}.
                {partlyResolved ? ` Pendientes: ${openDays.length}.` : ''}
                {detail.resolution_notes ? ` Motivo: ${detail.resolution_notes}` : ''}
                {detail.advance_authorized ? ' · Adelanto autorizado.' : ''}
              </p>
            ) : null}

            {editable ? (
              <>
                <div>
                  <label className={labelClass} htmlFor="resolve-notes">Motivo / notas {allApproved ? '(opcional)' : '(obligatorio si no se aprueba todo)'}</label>
                  <textarea id="resolve-notes" rows={2} className={inputClass} value={notes} maxLength={1000} onChange={(event) => setNotes(event.target.value)} />
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <Toggle checked={advance} onChange={setAdvance} />
                  <span title="Lo que exceda en enero–junio se descuenta del cupo de julio–diciembre. Para darle días de más (con autorización del DG) usa «Ajustar cupo» en la ficha del colaborador.">
                    Autorizar como adelanto si excede el cupo del semestre
                  </span>
                </label>
              </>
            ) : null}
          </>
        ) : null}
      </div>
    </DrawerShell>
  );
};
