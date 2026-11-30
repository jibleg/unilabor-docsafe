import { useEffect, useState } from 'react';
import { BellRing, CalendarCheck2, Calculator, DoorClosed, DoorOpen, Loader2, Save, Sun } from 'lucide-react';
import { applyCollective, closeWindow, openWindow, recomputeAllotments, remindWindow, saveWindow } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { Semester } from '../../../../types/vacations';
import { confirmAction } from '../../../../utils/confirm';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { cardClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../../employees/ui';
import { WINDOW_LABELS, fmtDate } from '../vacationFormat';
import { AccountingPanel } from './AccountingPanel';
import { DocumentsPanel } from './DocumentsPanel';

interface SemestersTabProps {
  semester: Semester;
  canManage: boolean;
  onChanged: () => void;
}

/** Ventana de solicitud del semestre (la abre y publica RH), cupos, dias colectivos, REH-REG-014 y Contabilidad. */
export const SemestersTab = ({ semester, canManage, onChanged }: SemestersTabProps) => {
  const [opens, setOpens] = useState(semester.window_opens_on ?? '');
  const [closes, setCloses] = useState(semester.window_closes_on ?? '');
  const [percent, setPercent] = useState(String(semester.share_percent));
  const [busy, setBusy] = useState('');

  useEffect(() => {
    setOpens(semester.window_opens_on ?? '');
    setCloses(semester.window_closes_on ?? '');
    setPercent(String(semester.share_percent));
  }, [semester]);

  const run = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    try {
      notifySuccess(await fn());
      onChanged();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo completar la acción.'));
    } finally {
      setBusy('');
    }
  };

  const dirty = opens !== (semester.window_opens_on ?? '') || closes !== (semester.window_closes_on ?? '') || percent !== String(semester.share_percent);

  return (
    <div className="space-y-4">
      <div className={cardClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--color-brand-700)]">{semester.label}</h2>
            <p className="text-xs text-[var(--unilabor-neutral)]">
              Del {fmtDate(semester.start_date)} al {fmtDate(semester.end_date)} · Ventana: <b>{WINDOW_LABELS[semester.window_status]}</b>
              {semester.window_published_at ? ` · publicada ${fmtDate(semester.window_published_at)}` : ''}
              {semester.collective_applied_at ? ` · colectivos aplicados ${fmtDate(semester.collective_applied_at)}` : ''}
            </p>
          </div>
        </div>
        {canManage ? (
          <>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <label className={labelClass} htmlFor="win-open">Abre</label>
                <input id="win-open" type="date" className={inputClass} value={opens} onChange={(event) => setOpens(event.target.value)} />
              </div>
              <div>
                <label className={labelClass} htmlFor="win-close">Cierra</label>
                <input id="win-close" type="date" className={inputClass} value={closes} onChange={(event) => setCloses(event.target.value)} />
              </div>
              <div>
                <label className={labelClass} htmlFor="win-percent">Cupo (% del derecho)</label>
                <input id="win-percent" type="number" min={1} max={100} className={`${inputClass} max-w-[6rem]`} value={percent} disabled={semester.window_status !== 'draft'} onChange={(event) => setPercent(event.target.value)} />
              </div>
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={!dirty || !opens || !closes || busy !== ''}
                onClick={() => void run('save', async () => {
                  await saveWindow(semester.id, { window_opens_on: opens, window_closes_on: closes, share_percent: semester.window_status === 'draft' ? Number(percent) : undefined });
                  return 'Fechas de la ventana guardadas.';
                })}
              >
                <Save size={15} aria-hidden="true" /> Guardar
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {semester.window_status !== 'open' ? (
                <button
                  type="button"
                  className={primaryButtonClass}
                  disabled={dirty || !semester.window_opens_on || busy !== ''}
                  title="Publica la ventana: fija los cupos y avisa a todos los que tienen derecho"
                  onClick={() => void (async () => {
                    if (!(await confirmAction('Abrir y publicar la ventana', `Se fijan los cupos del semestre y se avisa a todos los colaboradores con derecho que pueden y deben enviar su solicitud del ${fmtDate(semester.window_opens_on)} al ${fmtDate(semester.window_closes_on)}.`, 'Abrir ventana', 'primary'))) return;
                    await run('open', async () => `Ventana abierta. Se avisó a ${(await openWindow(semester.id)).notified} colaborador(es).`);
                  })()}
                >
                  {busy === 'open' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <DoorOpen size={15} aria-hidden="true" />}
                  {semester.window_status === 'closed' ? 'Reabrir ventana' : 'Abrir y publicar ventana'}
                </button>
              ) : (
                <>
                  <button type="button" className={secondaryButtonClass} disabled={busy !== ''} title="Avisar de nuevo a quien no ha enviado su solicitud" onClick={() => void run('remind', async () => `Recordatorio enviado a ${(await remindWindow(semester.id)).notified} colaborador(es).`)}>
                    <BellRing size={15} aria-hidden="true" /> Recordar
                  </button>
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    disabled={busy !== ''}
                    onClick={() => void (async () => {
                      if (!(await confirmAction('Cerrar la ventana', 'Después de cerrarla, a quien no solicitó le asignas sus días desde su ficha (asignación directa).', 'Cerrar ventana', 'primary'))) return;
                      await run('close', async () => {
                        await closeWindow(semester.id);
                        return 'Ventana cerrada.';
                      });
                    })()}
                  >
                    <DoorClosed size={15} aria-hidden="true" /> Cerrar ventana
                  </button>
                </>
              )}
              <button type="button" className={secondaryButtonClass} disabled={busy !== '' || semester.window_status === 'draft'} title="Vuelve a calcular el cupo de todos (tras capturar fechas de ingreso); no toca los ajustes" onClick={() => void run('recompute', async () => `Cupos recalculados para ${(await recomputeAllotments(semester.id)).employees} colaborador(es).`)}>
                <Calculator size={15} aria-hidden="true" /> Recalcular cupos
              </button>
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={busy !== ''}
                title="Registra los días colectivos del catálogo (Semana Santa, 24 y 31 de diciembre) a cada colaborador según su turno"
                onClick={() => void (async () => {
                  if (!(await confirmAction('Aplicar días colectivos', 'Se registran como vacaciones a quien ya cumplió un año, y como descanso concedido a quien aún no. Los ya aplicados no se repiten.', 'Aplicar', 'primary'))) return;
                  await run('collective', async () => {
                    const result = await applyCollective(semester.id);
                    return `Días colectivos aplicados a ${result.employees} colaborador(es): ${result.vacation_days} de vacaciones y ${result.company_rest_days} de descanso concedido.`;
                  });
                })()}
              >
                {busy === 'collective' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />} Aplicar días colectivos
              </button>
              {semester.window_open_today ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CalendarCheck2 size={14} aria-hidden="true" /> Recibiendo solicitudes hoy
                </span>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
      <DocumentsPanel semester={semester} canManage={canManage} onChanged={onChanged} />
      <AccountingPanel canManage={canManage} />
    </div>
  );
};
