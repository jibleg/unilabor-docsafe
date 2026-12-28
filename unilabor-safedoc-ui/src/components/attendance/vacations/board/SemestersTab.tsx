import { useEffect, useState } from 'react';
import { BellRing, CalendarCheck2, Calculator, DoorClosed, DoorOpen, Loader2, Save, Sun } from 'lucide-react';
import { applyCollective, calculateYearVacations, closeWindow, listUnscheduled, openWindow, remindWindow, saveWindow } from '../../../../api/service.api-vacations';
import type { AttendanceBranch } from '../../../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { Semester, UnscheduledEmployee } from '../../../../types/vacations';
import { confirmAction } from '../../../../utils/confirm';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { cardClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../../employees/ui';
import { WINDOW_LABELS, fmtDate, windowRangeText } from '../vacationFormat';
import { AccountingPanel } from './AccountingPanel';
import { DocumentsPanel } from './DocumentsPanel';
import { DateField } from '../../../DateField';

interface SemestersTabProps {
  semester: Semester;
  branches: AttendanceBranch[];
  /** Unidad elegida en el encabezado ('' = todas); la vista previa usa la misma. */
  branchId: string;
  onBranchChange: (branchId: string) => void;
  canManage: boolean;
  onChanged: () => void;
}

/**
 * Ventana de solicitud del semestre (la abre y publica RH) con sus dos
 * subventanas: en la 1.a gana la antiguedad y en la 2.a la fecha de solicitud.
 * Cupos, dias colectivos, quien tiene dias sin programar, REH-REG-014 y Contabilidad.
 */
export const SemestersTab = ({ semester, branches, branchId, onBranchChange, canManage, onChanged }: SemestersTabProps) => {
  const [opens, setOpens] = useState(semester.window_opens_on ?? '');
  const [closes, setCloses] = useState(semester.window_closes_on ?? '');
  const [opens2, setOpens2] = useState(semester.window2_opens_on ?? '');
  const [closes2, setCloses2] = useState(semester.window2_closes_on ?? '');
  const [percent, setPercent] = useState(String(semester.share_percent));
  const [busy, setBusy] = useState('');
  const [unscheduled, setUnscheduled] = useState<UnscheduledEmployee[]>([]);

  useEffect(() => {
    setOpens(semester.window_opens_on ?? '');
    setCloses(semester.window_closes_on ?? '');
    setOpens2(semester.window2_opens_on ?? '');
    setCloses2(semester.window2_closes_on ?? '');
    setPercent(String(semester.share_percent));
  }, [semester]);

  useEffect(() => {
    if (semester.window_status === 'draft') {
      setUnscheduled([]);
      return;
    }
    void listUnscheduled(semester.id)
      .then(setUnscheduled)
      .catch(() => setUnscheduled([]));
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

  const dirty =
    opens !== (semester.window_opens_on ?? '') ||
    closes !== (semester.window_closes_on ?? '') ||
    opens2 !== (semester.window2_opens_on ?? '') ||
    closes2 !== (semester.window2_closes_on ?? '') ||
    percent !== String(semester.share_percent);
  const secondIncomplete = Boolean(opens2) !== Boolean(closes2);

  return (
    <div className="space-y-4">
      <div className={cardClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--color-brand-700)]">{semester.label}</h2>
            <p className="text-xs text-[var(--unilabor-neutral)]">
              Del {fmtDate(semester.start_date)} al {fmtDate(semester.end_date)} · Ventana: <b>{WINDOW_LABELS[semester.window_status]}</b>
              {semester.window_opens_on ? ` · ${windowRangeText(semester)}` : ''}
              {semester.window_published_at ? ` · publicada ${fmtDate(semester.window_published_at)}` : ''}
              {semester.collective_applied_at ? ` · colectivos aplicados ${fmtDate(semester.collective_applied_at)}` : ''}
            </p>
          </div>
        </div>
        {canManage ? (
          <>
            <div className="mt-3 flex flex-wrap items-end gap-4">
              <fieldset className="flex items-end gap-2 rounded-xl border border-[rgba(15,23,42,0.12)] px-3 pb-2 pt-1">
                <legend className="px-1 text-[11px] font-semibold text-[var(--color-brand-700)]" title="Las solicitudes que llegan en esta subventana se ordenan por antigüedad">1.ª subventana · antigüedad</legend>
                <div>
                  <label className={labelClass} htmlFor="win-open">Abre</label>
                  <DateField id="win-open" inputClassName={inputClass} value={opens} onChange={(value) => setOpens(value)} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="win-close">Cierra</label>
                  <DateField id="win-close" inputClassName={inputClass} value={closes} onChange={(value) => setCloses(value)} />
                </div>
              </fieldset>
              <fieldset className="flex items-end gap-2 rounded-xl border border-[rgba(15,23,42,0.12)] px-3 pb-2 pt-1">
                <legend className="px-1 text-[11px] font-semibold text-[var(--color-brand-700)]" title="Las solicitudes que llegan en esta subventana se ordenan por fecha de solicitud">2.ª subventana · fecha de solicitud</legend>
                <div>
                  <label className={labelClass} htmlFor="win2-open">Abre</label>
                  <DateField id="win2-open" inputClassName={inputClass} value={opens2} onChange={(value) => setOpens2(value)} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="win2-close">Cierra</label>
                  <DateField id="win2-close" inputClassName={inputClass} value={closes2} onChange={(value) => setCloses2(value)} />
                </div>
              </fieldset>
              <div>
                <label className={labelClass} htmlFor="win-percent">Cupo (% del derecho)</label>
                <input id="win-percent" type="number" min={1} max={100} className={`${inputClass} max-w-[6rem]`} value={percent} disabled={semester.window_status !== 'draft'} onChange={(event) => setPercent(event.target.value)} />
              </div>
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={!dirty || !opens || !closes || secondIncomplete || busy !== ''}
                title={secondIncomplete ? 'Indica apertura y cierre de la 2.ª subventana, o deja ambas vacías' : undefined}
                onClick={() => void run('save', async () => {
                  await saveWindow(semester.id, {
                    window_opens_on: opens,
                    window_closes_on: closes,
                    window2_opens_on: opens2 || null,
                    window2_closes_on: closes2 || null,
                    share_percent: semester.window_status === 'draft' ? Number(percent) : undefined,
                  });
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
                  title="Publica la ventana y avisa a todos los que tienen derecho. Antes hay que pulsar «Calcular vacaciones»"
                  onClick={() => void (async () => {
                    if (!(await confirmAction('Abrir y publicar la ventana', `Se avisa a todos los colaboradores con derecho que pueden y deben enviar su solicitud (${windowRangeText(semester)}). Los cupos son los que calculó «Calcular vacaciones».`, 'Abrir ventana', 'primary'))) return;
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
                        const pending = await listUnscheduled(semester.id);
                        setUnscheduled(pending);
                        return pending.length
                          ? `Ventana cerrada. ${pending.length} colaborador(es) tienen días sin programar: asígnales sus fechas.`
                          : 'Ventana cerrada. Todos tienen sus días programados.';
                      });
                    })()}
                  >
                    <DoorClosed size={15} aria-hidden="true" /> Cerrar ventana
                  </button>
                </>
              )}
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={busy !== ''}
                title={`Crea los dos semestres de ${semester.year} (si faltan) y calcula el derecho y el cupo de cada colaborador con su fecha de ingreso actual. No toca los ajustes. Se puede volver a pulsar; al corregir una fecha de ingreso, su cupo se recalcula solo`}
                onClick={() => void run('calculate', async () => {
                  const result = await calculateYearVacations(semester.year);
                  return `Vacaciones ${result.year} calculadas para ${result.employees} colaborador(es) (${result.eligible} con derecho).`;
                })}
              >
                {busy === 'calculate' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Calculator size={15} aria-hidden="true" />} Calcular vacaciones
              </button>
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={busy !== ''}
                title="Registra los días colectivos del catálogo (Semana Santa, 24 y 31 de diciembre) a cada colaborador según su turno"
                onClick={() => void (async () => {
                  if (!(await confirmAction('Aplicar días colectivos', 'Los días que descuentan se registran como vacaciones a quien ya cumplió un año y como descanso concedido a quien aún no. Los que otorga el Director General sin descontar (por ejemplo, 24 y 31 de diciembre) son descanso concedido para todos. Los ya aplicados no se repiten.', 'Aplicar', 'primary'))) return;
                  await run('collective', async () => {
                    const result = await applyCollective(semester.id);
                    return `Días colectivos aplicados a ${result.employees} colaborador(es): ${result.vacation_days} de vacaciones y ${result.company_rest_days} de descanso concedido${result.granted_days ? ` (${result.granted_days} otorgados por el DG sin descontar)` : ''}.`;
                  });
                })()}
              >
                {busy === 'collective' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />} Aplicar días colectivos
              </button>
              {semester.window_open_today ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CalendarCheck2 size={14} aria-hidden="true" /> Recibiendo solicitudes hoy · {semester.window_tier_today === 2 ? '2.ª subventana' : '1.ª subventana'}
                </span>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
      {semester.window_status !== 'draft' ? (
        <div className={cardClass}>
          <h2 className="text-sm font-bold text-[var(--color-brand-700)]">Días sin programar ({unscheduled.length})</h2>
          <p className="mb-2 text-[11px] text-[var(--unilabor-neutral)]">
            Con derecho y días del cupo que aún no están aprobados ni en análisis. Al cerrar la ventana, asígnales sus fechas desde su ficha (Colaboradores › Asignación directa).
          </p>
          {unscheduled.length === 0 ? <p className="text-sm text-[var(--unilabor-neutral)]">Todos tienen sus días programados.</p> : null}
          <ul className="grid gap-1 text-xs sm:grid-cols-2 lg:grid-cols-3">
            {unscheduled.map((row) => (
              <li key={row.employee_id} className="rounded-lg bg-[rgba(248,250,252,0.95)] px-2 py-1">
                <span className="font-semibold">{row.full_name}</span> · {row.available_days} día(s)
                <span className="block text-[11px] text-[var(--unilabor-neutral)]">
                  {[row.position, row.branch_name].filter(Boolean).join(' · ')}
                  {row.has_request ? '' : ' · sin solicitud'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <DocumentsPanel semester={semester} branches={branches} branchId={branchId} onBranchChange={onBranchChange} canManage={canManage} onChanged={onChanged} />
      <AccountingPanel canManage={canManage} />
    </div>
  );
};
