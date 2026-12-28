import { useEffect, useMemo, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { applyAuthority, listCalendarDays, previewForEmployee, submitOnBehalf } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { SignaturePad } from '../../../helpdesk/SignaturePad';
import type { DraftEvaluation, GridDay, Semester, VacationIncident } from '../../../../types/vacations';
import { notifySuccess, notifyWarning } from '../../../../utils/notify';
import { DrawerShell } from '../../schedule/DrawerShell';
import { inputClass, labelClass, primaryButtonClass } from '../../employees/ui';
import { EvaluationBox } from '../EvaluationBox';
import { SemesterCalendar } from '../SemesterCalendar';
import { COLLECTIVE_DAY_MESSAGE, describeDates, toggleInSet } from '../vacationFormat';

export type ActionMode = 'authority_move' | 'direct_assignment' | 'on_behalf';
type PaperKind = 'request' | 'privileged_change' | 'force_majeure';

interface ActionDrawerProps {
  mode: ActionMode | null;
  employee: { id: number; full_name: string };
  semesters: Semester[];
  initialSemesterId: number;
  incidents: VacationIncident[];
  today: string;
  onClose: () => void;
  onDone: () => void;
}

const TITLES: Record<ActionMode, string> = {
  authority_move: 'Mover vacaciones por autoridad',
  direct_assignment: 'Asignación directa',
  on_behalf: 'Capturar solicitud entregada en papel',
};

const expand = (incident: VacationIncident): string[] => {
  const dates: string[] = [];
  for (let cursor = new Date(`${incident.start_date}T00:00:00Z`); cursor <= new Date(`${incident.end_date}T00:00:00Z`); cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    dates.push(cursor.toISOString().slice(0, 10));
  }
  return dates;
};

/** Accion de RH sobre las vacaciones de un colaborador, con validacion en linea antes de aplicar. */
export const ActionDrawer = ({ mode, employee, semesters, initialSemesterId, incidents, today, onClose, onDone }: ActionDrawerProps) => {
  const [semesterId, setSemesterId] = useState(initialSemesterId);
  const [days, setDays] = useState<GridDay[]>([]);
  const [addDays, setAddDays] = useState<Set<string>>(new Set());
  const [removeDays, setRemoveDays] = useState<Set<string>>(new Set());
  const [paperKind, setPaperKind] = useState<PaperKind>('request');
  const [reason, setReason] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [evaluation, setEvaluation] = useState<DraftEvaluation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const semester = semesters.find((item) => item.id === semesterId) ?? semesters[0];

  useEffect(() => {
    if (!mode) return;
    setAddDays(new Set());
    setRemoveDays(new Set());
    setReason('');
    setEvaluation(null);
    setError('');
  }, [mode, semesterId]);

  useEffect(() => {
    if (!mode || !semester) return;
    void listCalendarDays(semester.start_date, semester.end_date)
      .then((data) => setDays(data.grid))
      .catch((err) => setError(getApiErrorMessage(err, 'No se pudo cargar el calendario.')));
  }, [mode, semester]);

  const approved = useMemo(
    () => new Set(incidents.filter((item) => item.status === 'authorized' && item.type === 'vacation' && item.kind !== 'collective').flatMap(expand)),
    [incidents],
  );
  const collective = useMemo(
    () => new Set(incidents.filter((item) => item.status === 'authorized' && (item.type === 'company_rest' || item.kind === 'collective')).flatMap(expand)),
    [incidents],
  );
  const kind = mode === 'on_behalf' ? paperKind : mode ?? 'direct_assignment';
  const addList = useMemo(() => [...addDays].sort(), [addDays]);
  const removeList = useMemo(() => [...removeDays].sort(), [removeDays]);

  useEffect(() => {
    if (!mode || (addList.length === 0 && removeList.length === 0)) {
      setEvaluation(null);
      return;
    }
    let active = true;
    setLoading(true);
    const handle = window.setTimeout(() => {
      previewForEmployee({ employee_id: employee.id, kind, add_days: addList, remove_days: removeList })
        .then((data) => {
          if (!active) return;
          setEvaluation(data);
          setError('');
        })
        .catch((err) => active && setError(getApiErrorMessage(err, 'No se pudieron revisar las fechas.')))
        .finally(() => active && setLoading(false));
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [mode, kind, employee.id, addList, removeList]);

  const onDayClick = (date: string, day: GridDay) => {
    if (collective.has(date)) {
      notifyWarning(`${COLLECTIVE_DAY_MESSAGE} Si la persona trabajará ese día, se cancela en Asistencias › Incidencias.`);
      return;
    }
    if (approved.has(date)) {
      if (kind === 'direct_assignment' || kind === 'request') {
        notifyWarning(
          mode === 'on_behalf'
            ? 'Ese día ya es vacaciones aprobadas: para quitarlo elige un trámite de cambio.'
            : 'Ese día ya es vacaciones aprobadas: para quitarlo usa «Mover vacaciones por autoridad».',
        );
        return;
      }
      setRemoveDays((set) => toggleInSet(set, date));
      return;
    }
    if (day.holiday) {
      notifyWarning(`${day.holiday}: es descanso obligatorio por ley, no se registra como vacaciones.`);
      return;
    }
    setAddDays((set) => toggleInSet(set, date));
  };

  const needsReason = mode !== 'on_behalf' || paperKind === 'force_majeure';
  const canSave = !saving && !loading && evaluation !== null && evaluation.errors.length === 0 && (!needsReason || reason.trim().length >= 5);

  const save = async () => {
    if (!mode) return;
    setSaving(true);
    try {
      const result =
        mode === 'on_behalf'
          ? await submitOnBehalf({ employee_id: employee.id, kind: paperKind, add_days: addList, remove_days: removeList, reason: reason.trim() || undefined, signature: signature ?? undefined })
          : await applyAuthority({ employee_id: employee.id, kind: mode, add_days: addList, remove_days: removeList, reason: reason.trim() });
      notifySuccess(mode === 'on_behalf' ? `Solicitud ${result.folio} registrada: queda en la bandeja.` : `${result.folio} aplicado y avisado al colaborador.`);
      result.warnings.forEach((warning) => notifyWarning(warning));
      onDone();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo aplicar.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DrawerShell open={mode !== null} title={mode ? TITLES[mode] : ''} subtitle={employee.full_name} onClose={onClose} busy={saving} widthClass="max-w-4xl">
      <div className="space-y-3 pb-2">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span className={labelClass}>Semestre</span>
            <select className={inputClass} value={semesterId} onChange={(event) => setSemesterId(Number(event.target.value))}>
              {semesters.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </div>
          {mode === 'on_behalf' ? (
            <div>
              <span className={labelClass}>Trámite</span>
              <select className={inputClass} value={paperKind} onChange={(event) => setPaperKind(event.target.value as PaperKind)}>
                <option value="request">Solicitud</option>
                <option value="privileged_change">Cambio con privilegio</option>
                <option value="force_majeure">Cambio por fuerza mayor</option>
              </select>
            </div>
          ) : null}
          <p className="text-[11px] text-[var(--unilabor-neutral)]">
            {kind === 'direct_assignment' || kind === 'request' ? 'Toca los días libres para agregarlos.' : 'Toca un día aprobado (verde) para quitarlo y uno libre para agregarlo.'}
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
          <SemesterCalendar
            days={days}
            approved={approved}
            collective={collective}
            addSelected={addDays}
            removeSelected={removeDays}
            onDayClick={onDayClick}
            minDate={today}
            columns={2}
          />
          <div className="space-y-3">
            <div className="rounded-lg bg-[rgba(248,250,252,0.95)] px-3 py-2 text-xs">
              {removeList.length ? <p><span className="font-semibold text-rose-700">Se quitan:</span> {describeDates(removeList)}</p> : null}
              {addList.length ? <p><span className="font-semibold text-[var(--color-brand-700)]">Se agregan:</span> {describeDates(addList)}</p> : null}
              {!addList.length && !removeList.length ? <p className="text-[var(--unilabor-neutral)]">Sin días elegidos.</p> : null}
            </div>
            <EvaluationBox evaluation={evaluation} loading={loading} error={error} />
            <div>
              <label className={labelClass} htmlFor="action-reason">Motivo {needsReason ? '(obligatorio)' : '(opcional)'}</label>
              <textarea id="action-reason" rows={2} className={inputClass} value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} />
            </div>
            {mode === 'on_behalf' ? (
              <SignaturePad label="Firma del formato en papel (opcional)" hint="Pega o carga la imagen de la firma del formato." onChange={setSignature} allowUpload />
            ) : (
              <p className="text-[11px] text-[var(--unilabor-neutral)]">Se aplica al momento y el colaborador recibe el aviso en la aplicación.</p>
            )}
            <button type="button" className={`${primaryButtonClass} w-full`} disabled={!canSave} onClick={() => void save()}>
              {saving ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}
              {mode === 'on_behalf' ? 'Registrar solicitud' : 'Aplicar'}
            </button>
          </div>
        </div>
      </div>
    </DrawerShell>
  );
};
